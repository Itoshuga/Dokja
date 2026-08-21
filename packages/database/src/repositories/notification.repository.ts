import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
} from "drizzle-orm";

import type { Database } from "../client.js";
import { chapters, series } from "../schema/catalog.js";
import {
  notificationChapters,
  notifications,
  outboxEvents,
} from "../schema/notifications.js";
import {
  notificationDeliveries,
  pushSubscriptions,
} from "../schema/push.js";
import { libraryEntries } from "../schema/user-data.js";

export type NotificationListRecord = Readonly<{
  id: string;
  type: "NEW_CHAPTER";
  readAt: Date | null;
  createdAt: Date;
  series: Readonly<{
    id: string | null;
    slug: string;
    title: string;
    coverUrl: string | null;
  }>;
  chapters: readonly Readonly<{
    id: string | null;
    numberLabel: string;
  }>[];
}>;

export type NotificationPage = Readonly<{
  items: readonly NotificationListRecord[];
  page: number;
  perPage: number;
  totalItems: number;
  totalPages: number;
}>;

type NewChapterNotificationEvent = Readonly<{
  id: string;
  seriesId: string | null;
  seriesSlug: string;
  seriesTitle: string;
  createdAt: Date;
  chapters: readonly Readonly<{ id: string; numberLabel: string }>[];
  processedAt: Date | null;
}>;

export class NotificationRepository {
  constructor(private readonly db: Database) {}

  async loadNewChapterEvent(
    eventId: string,
  ): Promise<NewChapterNotificationEvent | null> {
    const [event] = await this.db
      .select({
        id: outboxEvents.id,
        seriesId: outboxEvents.aggregateId,
        payload: outboxEvents.payload,
        createdAt: outboxEvents.createdAt,
        processedAt: outboxEvents.processedAt,
        seriesSlug: series.slug,
        seriesTitle: series.title,
      })
      .from(outboxEvents)
      .leftJoin(series, eq(series.id, outboxEvents.aggregateId))
      .where(
        and(
          eq(outboxEvents.id, eventId),
          eq(outboxEvents.type, "CHAPTERS_DISCOVERED"),
        ),
      )
      .limit(1);
    if (!event) return null;

    const eventChapters = event.payload.chapterIds.length
      ? await this.db
          .select({ id: chapters.id, numberLabel: chapters.numberLabel })
          .from(chapters)
          .where(inArray(chapters.id, [...event.payload.chapterIds]))
          .orderBy(
            asc(chapters.number),
            asc(chapters.volume),
            asc(chapters.variant),
          )
      : [];

    return {
      id: event.id,
      seriesId: event.seriesId,
      seriesSlug: event.seriesSlug ?? "series-indisponible",
      seriesTitle: event.seriesTitle ?? "Série indisponible",
      createdAt: event.createdAt,
      chapters: eventChapters,
      processedAt: event.processedAt,
    };
  }

  async createNewChapterNotificationBatch(
    event: NewChapterNotificationEvent,
    afterEntryId: string | null,
    batchSize: number,
  ) {
    if (!event.seriesId || event.chapters.length === 0) {
      return {
        created: 0,
        deliveriesCreated: 0,
        eligible: 0,
        nextCursor: null,
      };
    }

    return this.db.transaction(async (transaction) => {
      const filters = [
        eq(libraryEntries.seriesId, event.seriesId!),
        eq(libraryEntries.notifyNewChapters, true),
        lte(libraryEntries.createdAt, event.createdAt),
      ];
      if (afterEntryId) filters.push(gt(libraryEntries.id, afterEntryId));

      const entries = await transaction
        .select({ id: libraryEntries.id, userId: libraryEntries.userId })
        .from(libraryEntries)
        .where(and(...filters))
        .orderBy(asc(libraryEntries.id))
        .limit(batchSize);
      if (entries.length === 0) {
        return {
          created: 0,
          deliveriesCreated: 0,
          eligible: 0,
          nextCursor: null,
        };
      }

      const inserted = await transaction
        .insert(notifications)
        .values(
          entries.map(({ userId }) => ({
            createdAt: event.createdAt,
            eventId: event.id,
            seriesId: event.seriesId,
            seriesSlugSnapshot: event.seriesSlug,
            seriesTitleSnapshot: event.seriesTitle,
            type: "NEW_CHAPTER" as const,
            userId,
          })),
        )
        .onConflictDoNothing({
          target: [notifications.userId, notifications.eventId],
        })
        .returning({ id: notifications.id, userId: notifications.userId });

      if (inserted.length > 0) {
        await transaction.insert(notificationChapters).values(
          inserted.flatMap(({ id: notificationId }) =>
            event.chapters.map((chapter, position) => ({
              chapterId: chapter.id,
              notificationId,
              numberLabelSnapshot: chapter.numberLabel,
              position,
            })),
          ),
        );
      }

      const subscriptions = inserted.length
        ? await transaction
            .select({
              id: pushSubscriptions.id,
              userId: pushSubscriptions.userId,
            })
            .from(pushSubscriptions)
            .where(
              and(
                inArray(
                  pushSubscriptions.userId,
                  inserted.map(({ userId }) => userId),
                ),
                lte(pushSubscriptions.createdAt, event.createdAt),
              ),
            )
        : [];
      const subscriptionsByUser = new Map<string, string[]>();
      for (const subscription of subscriptions) {
        const userSubscriptions =
          subscriptionsByUser.get(subscription.userId) ?? [];
        userSubscriptions.push(subscription.id);
        subscriptionsByUser.set(subscription.userId, userSubscriptions);
      }
      const deliveries = inserted.flatMap((notification) =>
        (subscriptionsByUser.get(notification.userId) ?? []).map(
          (subscriptionId) => ({
            notificationId: notification.id,
            subscriptionId,
          }),
        ),
      );
      const deliveryRows = deliveries.length
        ? await transaction
            .insert(notificationDeliveries)
            .values(deliveries)
            .onConflictDoNothing({
              target: [
                notificationDeliveries.notificationId,
                notificationDeliveries.subscriptionId,
                notificationDeliveries.channel,
              ],
            })
            .returning({ id: notificationDeliveries.id })
        : [];

      return {
        created: inserted.length,
        deliveriesCreated: deliveryRows.length,
        eligible: entries.length,
        nextCursor: entries.length === batchSize ? entries.at(-1)!.id : null,
      };
    });
  }

  async markEventProcessed(eventId: string, processedAt: Date): Promise<void> {
    await this.db
      .update(outboxEvents)
      .set({ processedAt })
      .where(
        and(eq(outboxEvents.id, eventId), isNull(outboxEvents.processedAt)),
      );
  }

  async listForUser(
    userId: string,
    page: number,
    perPage: number,
  ): Promise<NotificationPage> {
    const offset = (page - 1) * perPage;
    const [items, [total]] = await Promise.all([
      this.db
        .select({
          id: notifications.id,
          type: notifications.type,
          readAt: notifications.readAt,
          createdAt: notifications.createdAt,
          seriesId: notifications.seriesId,
          seriesSlug: notifications.seriesSlugSnapshot,
          seriesTitle: notifications.seriesTitleSnapshot,
          coverUrl: series.coverUrl,
        })
        .from(notifications)
        .leftJoin(series, eq(series.id, notifications.seriesId))
        .where(eq(notifications.userId, userId))
        .orderBy(desc(notifications.createdAt), desc(notifications.id))
        .limit(perPage)
        .offset(offset),
      this.db
        .select({ value: count() })
        .from(notifications)
        .where(eq(notifications.userId, userId)),
    ]);

    const itemIds = items.map(({ id }) => id);
    const chapterRows = itemIds.length
      ? await this.db
          .select({
            notificationId: notificationChapters.notificationId,
            id: notificationChapters.chapterId,
            numberLabel: notificationChapters.numberLabelSnapshot,
          })
          .from(notificationChapters)
          .where(inArray(notificationChapters.notificationId, itemIds))
          .orderBy(
            asc(notificationChapters.notificationId),
            asc(notificationChapters.position),
          )
      : [];
    const byNotification = new Map<
      string,
      { id: string | null; numberLabel: string }[]
    >();
    for (const chapter of chapterRows) {
      const group = byNotification.get(chapter.notificationId) ?? [];
      group.push({ id: chapter.id, numberLabel: chapter.numberLabel });
      byNotification.set(chapter.notificationId, group);
    }

    const totalItems = total?.value ?? 0;
    return {
      items: items.map((item) => ({
        id: item.id,
        type: item.type,
        readAt: item.readAt,
        createdAt: item.createdAt,
        series: {
          id: item.seriesId,
          slug: item.seriesSlug,
          title: item.seriesTitle,
          coverUrl: item.coverUrl,
        },
        chapters: byNotification.get(item.id) ?? [],
      })),
      page,
      perPage,
      totalItems,
      totalPages: Math.ceil(totalItems / perPage),
    };
  }

  async countUnread(userId: string): Promise<number> {
    const [row] = await this.db
      .select({ value: count() })
      .from(notifications)
      .where(
        and(eq(notifications.userId, userId), isNull(notifications.readAt)),
      );
    return row?.value ?? 0;
  }

  async markRead(userId: string, notificationId: string, readAt: Date) {
    const [updated] = await this.db
      .update(notifications)
      .set({ readAt })
      .where(
        and(
          eq(notifications.id, notificationId),
          eq(notifications.userId, userId),
          isNull(notifications.readAt),
        ),
      )
      .returning({ id: notifications.id, readAt: notifications.readAt });
    if (updated) return updated;

    const [existing] = await this.db
      .select({ id: notifications.id, readAt: notifications.readAt })
      .from(notifications)
      .where(
        and(
          eq(notifications.id, notificationId),
          eq(notifications.userId, userId),
        ),
      )
      .limit(1);
    return existing ?? null;
  }

  async markAllRead(userId: string, readAt: Date): Promise<number> {
    const updated = await this.db
      .update(notifications)
      .set({ readAt })
      .where(
        and(eq(notifications.userId, userId), isNull(notifications.readAt)),
      )
      .returning({ id: notifications.id });
    return updated.length;
  }
}
