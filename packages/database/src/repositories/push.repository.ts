import {
  and,
  asc,
  eq,
  min,
  sql,
} from "drizzle-orm";

import type { Database } from "../client.js";
import { notificationChapters, notifications } from "../schema/notifications.js";
import {
  notificationDeliveries,
  pushSubscriptions,
} from "../schema/push.js";

export type PushSubscriptionInput = Readonly<{
  endpoint: string;
  keys: Readonly<{ auth: string; p256dh: string }>;
}>;

export type SavePushSubscriptionResult =
  | Readonly<{ status: "CREATED" | "UPDATED"; id: string }>
  | Readonly<{ status: "OWNERSHIP_CONFLICT" }>;

export type PushDeliveryNotification = Readonly<{
  id: string;
  readAt: Date | null;
  seriesId: string | null;
  seriesSlug: string;
  seriesTitle: string;
  chapters: readonly Readonly<{ id: string | null; numberLabel: string }>[];
  deliveries: readonly Readonly<{
    id: string;
    subscription: Readonly<{
      id: string;
      endpoint: string;
      auth: string;
      p256dh: string;
    }>;
  }>[];
}>;

export class PushRepository {
  constructor(private readonly db: Database) {}

  async saveSubscription(
    userId: string,
    subscription: PushSubscriptionInput,
    now: Date,
  ): Promise<SavePushSubscriptionResult> {
    return this.db.transaction(async (transaction) => {
      const [created] = await transaction
        .insert(pushSubscriptions)
        .values({
          userId,
          endpoint: subscription.endpoint,
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: pushSubscriptions.endpoint })
        .returning({ id: pushSubscriptions.id });
      if (created) return { status: "CREATED", id: created.id };

      const [existing] = await transaction
        .select({ id: pushSubscriptions.id, userId: pushSubscriptions.userId })
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.endpoint, subscription.endpoint))
        .limit(1);
      if (!existing || existing.userId !== userId) {
        return { status: "OWNERSHIP_CONFLICT" };
      }

      await transaction
        .update(pushSubscriptions)
        .set({
          auth: subscription.keys.auth,
          p256dh: subscription.keys.p256dh,
          updatedAt: now,
        })
        .where(
          and(
            eq(pushSubscriptions.id, existing.id),
            eq(pushSubscriptions.userId, userId),
          ),
        );
      return { status: "UPDATED", id: existing.id };
    });
  }

  async isSubscriptionOwnedByUser(
    userId: string,
    endpoint: string,
  ): Promise<boolean> {
    const [row] = await this.db
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.userId, userId),
          eq(pushSubscriptions.endpoint, endpoint),
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  async deleteSubscriptionForUser(
    userId: string,
    endpoint: string,
  ): Promise<boolean> {
    const deleted = await this.db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.userId, userId),
          eq(pushSubscriptions.endpoint, endpoint),
        ),
      )
      .returning({ id: pushSubscriptions.id });
    return deleted.length > 0;
  }

  async listPendingNotificationIds(limit: number): Promise<readonly string[]> {
    const rows = await this.db
      .select({
        notificationId: notificationDeliveries.notificationId,
        oldest: min(notificationDeliveries.createdAt),
      })
      .from(notificationDeliveries)
      .where(
        and(
          eq(notificationDeliveries.channel, "WEB_PUSH"),
          eq(notificationDeliveries.status, "PENDING"),
        ),
      )
      .groupBy(notificationDeliveries.notificationId)
      .orderBy(asc(min(notificationDeliveries.createdAt)))
      .limit(limit);
    return rows.map(({ notificationId }) => notificationId);
  }

  async loadPendingDelivery(
    notificationId: string,
  ): Promise<PushDeliveryNotification | null> {
    const [notification] = await this.db
      .select({
        id: notifications.id,
        readAt: notifications.readAt,
        seriesId: notifications.seriesId,
        seriesSlug: notifications.seriesSlugSnapshot,
        seriesTitle: notifications.seriesTitleSnapshot,
      })
      .from(notifications)
      .where(eq(notifications.id, notificationId))
      .limit(1);
    if (!notification) return null;

    const [chapterRows, deliveryRows] = await Promise.all([
      this.db
        .select({
          id: notificationChapters.chapterId,
          numberLabel: notificationChapters.numberLabelSnapshot,
        })
        .from(notificationChapters)
        .where(eq(notificationChapters.notificationId, notificationId))
        .orderBy(asc(notificationChapters.position)),
      this.db
        .select({
          id: notificationDeliveries.id,
          subscriptionId: pushSubscriptions.id,
          endpoint: pushSubscriptions.endpoint,
          auth: pushSubscriptions.auth,
          p256dh: pushSubscriptions.p256dh,
        })
        .from(notificationDeliveries)
        .innerJoin(
          pushSubscriptions,
          eq(pushSubscriptions.id, notificationDeliveries.subscriptionId),
        )
        .innerJoin(
          notifications,
          and(
            eq(notifications.id, notificationDeliveries.notificationId),
            eq(notifications.userId, pushSubscriptions.userId),
          ),
        )
        .where(
          and(
            eq(notificationDeliveries.notificationId, notificationId),
            eq(notificationDeliveries.channel, "WEB_PUSH"),
            eq(notificationDeliveries.status, "PENDING"),
          ),
        ),
    ]);

    return {
      ...notification,
      chapters: chapterRows,
      deliveries: deliveryRows.map((delivery) => ({
        id: delivery.id,
        subscription: {
          id: delivery.subscriptionId,
          endpoint: delivery.endpoint,
          auth: delivery.auth,
          p256dh: delivery.p256dh,
        },
      })),
    };
  }

  async markAccepted(
    deliveryId: string,
    subscriptionId: string,
    acceptedAt: Date,
  ): Promise<void> {
    await this.db.transaction(async (transaction) => {
      await transaction
        .update(notificationDeliveries)
        .set({
          acceptedAt,
          attemptCount: sql`${notificationDeliveries.attemptCount} + 1`,
          lastErrorCode: null,
          status: "ACCEPTED",
          updatedAt: acceptedAt,
        })
        .where(
          and(
            eq(notificationDeliveries.id, deliveryId),
            eq(notificationDeliveries.status, "PENDING"),
          ),
        );
      await transaction
        .update(pushSubscriptions)
        .set({
          lastFailureCode: null,
          lastSuccessAt: acceptedAt,
          updatedAt: acceptedAt,
        })
        .where(eq(pushSubscriptions.id, subscriptionId));
    });
  }

  async markTransientFailure(
    deliveryId: string,
    subscriptionId: string,
    errorCode: string,
    failedAt: Date,
  ): Promise<void> {
    await this.recordFailure(
      deliveryId,
      subscriptionId,
      errorCode,
      failedAt,
      false,
    );
  }

  async markPermanentFailure(
    deliveryId: string,
    subscriptionId: string,
    errorCode: string,
    failedAt: Date,
  ): Promise<void> {
    await this.recordFailure(
      deliveryId,
      subscriptionId,
      errorCode,
      failedAt,
      true,
    );
  }

  private async recordFailure(
    deliveryId: string,
    subscriptionId: string,
    errorCode: string,
    failedAt: Date,
    permanent: boolean,
  ): Promise<void> {
    await this.db.transaction(async (transaction) => {
      await transaction
        .update(notificationDeliveries)
        .set({
          attemptCount: sql`${notificationDeliveries.attemptCount} + 1`,
          failedAt: permanent ? failedAt : null,
          lastErrorCode: errorCode,
          ...(permanent ? { status: "FAILED" as const } : {}),
          updatedAt: failedAt,
        })
        .where(
          and(
            eq(notificationDeliveries.id, deliveryId),
            eq(notificationDeliveries.status, "PENDING"),
          ),
        );
      await transaction
        .update(pushSubscriptions)
        .set({
          lastFailureAt: failedAt,
          lastFailureCode: errorCode,
          updatedAt: failedAt,
        })
        .where(eq(pushSubscriptions.id, subscriptionId));
    });
  }

  async deleteExpiredSubscription(subscriptionId: string): Promise<void> {
    await this.db
      .delete(pushSubscriptions)
      .where(eq(pushSubscriptions.id, subscriptionId));
  }

  async markPendingSkipped(notificationId: string, skippedAt: Date) {
    const rows = await this.db
      .update(notificationDeliveries)
      .set({ status: "SKIPPED", updatedAt: skippedAt })
      .where(
        and(
          eq(notificationDeliveries.notificationId, notificationId),
          eq(notificationDeliveries.status, "PENDING"),
        ),
      )
      .returning({ id: notificationDeliveries.id });
    return rows.length;
  }

}
