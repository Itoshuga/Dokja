import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  max,
  or,
  sql,
} from "drizzle-orm";
import {
  defaultNewChapterNotifications,
  type InitialProgressMode,
  type LibraryStatus,
} from "@dokja/domain";

import type { Database } from "../client.js";
import {
  chapterProgress,
  chapters,
  libraryEntries,
  readingActivityEvents,
  series,
  seriesSources,
  seriesTitles,
} from "../schema/index.js";

const canonicalChapterOrder = [
  asc(chapters.number),
  asc(sql`length(${chapters.numberLabel})`),
  asc(chapters.numberLabel),
  sql`${chapters.volume} asc nulls first`,
  asc(chapters.variant),
  asc(chapters.id),
] as const;

export type TrackingChapter = Readonly<{
  id: string;
  number: string;
  numberLabel: string;
  volume: string | null;
  variant: string;
  title: string | null;
  publishedAt: Date | null;
  read: boolean;
}>;

export type ProgressSnapshot = Readonly<{
  read: number;
  total: number;
  percentage: number;
  nextChapter: Readonly<{
    id: string;
    numberLabel: string;
  }> | null;
}>;

export type ChapterPickerRecord = Readonly<{
  id: string;
  numberLabel: string;
  title: string | null;
  volume: string | null;
}>;

export type InitialProgressResult = Readonly<{
  ready: boolean;
  markedThrough: number;
  status: LibraryStatus;
  notifyNewChapters: boolean;
  targetChapterId: string | null;
}>;

export function resolveInitialProgressStatus(
  mode: InitialProgressMode,
  catalogStatus: (typeof series.$inferSelect)["status"],
): LibraryStatus {
  if (mode === "PLANNED") return "PLANNED";
  if (mode === "FINISHED" && catalogStatus === "COMPLETED") {
    return "COMPLETED";
  }
  return "READING";
}

export type SeriesDetailRecord = Readonly<{
  refreshDue: boolean;
  series: Readonly<{
    id: string;
    slug: string;
    title: string;
    description: string | null;
    type: (typeof series.$inferSelect)["type"];
    status: (typeof series.$inferSelect)["status"];
    originalLanguage: string | null;
    publicationYear: number | null;
    coverUrl: string | null;
    alternativeTitles: readonly string[];
  }>;
  inLibrary: boolean;
  libraryStatus: LibraryStatus | null;
  notifyNewChapters: boolean | null;
  progress: ProgressSnapshot;
  chapters: readonly TrackingChapter[];
  pagination: Readonly<{
    page: number;
    perPage: number;
    totalItems: number;
    totalPages: number;
  }>;
}>;

export type LibraryItemRecord = Readonly<{
  entryId: string;
  status: (typeof libraryEntries.$inferSelect)["status"];
  notifyNewChapters: boolean;
  addedAt: Date;
  updatedAt: Date;
  lastReadAt: Date | null;
  latestChapterAt: Date | null;
  series: Readonly<{
    id: string;
    slug: string;
    title: string;
    type: (typeof series.$inferSelect)["type"];
    status: (typeof series.$inferSelect)["status"];
    coverUrl: string | null;
  }>;
  progress: ProgressSnapshot;
  remaining: number;
  isUpToDate: boolean;
}>;

export const LIBRARY_SORTS = [
  "RECENTLY_READ",
  "RECENTLY_UPDATED",
  "RECENTLY_ADDED",
  "TITLE",
  "PROGRESS",
] as const;

export type LibrarySort = (typeof LIBRARY_SORTS)[number];

export type LibraryListOptions = Readonly<{
  status: LibraryStatus | null;
  query: string;
  sort: LibrarySort;
  page: number;
  perPage: number;
}>;

export type LibraryCounts = Record<"ALL" | LibraryStatus, number>;

export type LibraryPageRecord = Readonly<{
  items: readonly LibraryItemRecord[];
  continueReading: readonly LibraryItemRecord[];
  counts: LibraryCounts;
  pagination: Readonly<{
    page: number;
    perPage: number;
    totalItems: number;
    totalPages: number;
  }>;
}>;

function percentage(read: number, total: number) {
  if (total === 0) return 0;
  return Math.round((read / total) * 1_000) / 10;
}

export function pageContainingChapter(
  orderedChapterIds: readonly string[],
  chapterId: string,
  perPage: number,
  fallbackPage: number,
) {
  const targetIndex = orderedChapterIds.indexOf(chapterId);
  return targetIndex < 0 ? fallbackPage : Math.floor(targetIndex / perPage) + 1;
}

export class TrackingRepository {
  constructor(private readonly db: Database) {}

  async findSeriesBySlug(
    slug: string,
    userId: string | null,
    page: number,
    perPage: number,
    chapterId: string | null,
  ): Promise<SeriesDetailRecord | null> {
    const [record] = await this.db
      .select({
        id: series.id,
        slug: series.slug,
        title: series.title,
        description: series.description,
        type: series.type,
        status: series.status,
        originalLanguage: series.originalLanguage,
        publicationYear: series.publicationYear,
        coverUrl: series.coverUrl,
      })
      .from(series)
      .where(eq(series.slug, slug))
      .limit(1);

    if (!record) return null;

    let resolvedPage = page;
    if (chapterId) {
      const orderedChapters = await this.db
        .select({ id: chapters.id })
        .from(chapters)
        .where(eq(chapters.seriesId, record.id))
        .orderBy(...canonicalChapterOrder);
      resolvedPage = pageContainingChapter(
        orderedChapters.map((chapter) => chapter.id),
        chapterId,
        perPage,
        page,
      );
    }

    const [titles, progress, chapterRows, inLibrary, source] =
      await Promise.all([
        this.db
          .select({ title: seriesTitles.title })
          .from(seriesTitles)
          .where(eq(seriesTitles.seriesId, record.id))
          .orderBy(asc(seriesTitles.title)),
        this.getProgress(userId, record.id),
        userId
          ? this.db
              .select({
                id: chapters.id,
                number: chapters.number,
                numberLabel: chapters.numberLabel,
                volume: chapters.volume,
                variant: chapters.variant,
                title: chapters.title,
                publishedAt: chapters.publishedAt,
                readAt: chapterProgress.readAt,
              })
              .from(chapters)
              .leftJoin(
                chapterProgress,
                and(
                  eq(chapterProgress.chapterId, chapters.id),
                  eq(chapterProgress.userId, userId),
                ),
              )
              .where(eq(chapters.seriesId, record.id))
              .orderBy(...canonicalChapterOrder)
              .limit(perPage)
              .offset((resolvedPage - 1) * perPage)
          : this.db
              .select({
                id: chapters.id,
                number: chapters.number,
                numberLabel: chapters.numberLabel,
                volume: chapters.volume,
                variant: chapters.variant,
                title: chapters.title,
                publishedAt: chapters.publishedAt,
                readAt: sql<Date | null>`null`,
              })
              .from(chapters)
              .where(eq(chapters.seriesId, record.id))
              .orderBy(...canonicalChapterOrder)
              .limit(perPage)
              .offset((resolvedPage - 1) * perPage),
        userId
          ? this.db
              .select({
                id: libraryEntries.id,
                status: libraryEntries.status,
                notifyNewChapters: libraryEntries.notifyNewChapters,
              })
              .from(libraryEntries)
              .where(
                and(
                  eq(libraryEntries.userId, userId),
                  eq(libraryEntries.seriesId, record.id),
                ),
              )
              .limit(1)
          : Promise.resolve([]),
        this.db
          .select({ nextSyncAt: seriesSources.nextSyncAt })
          .from(seriesSources)
          .where(eq(seriesSources.seriesId, record.id))
          .orderBy(asc(seriesSources.nextSyncAt))
          .limit(1),
      ]);

    return {
      refreshDue: Boolean(
        source[0]?.nextSyncAt && source[0].nextSyncAt.getTime() <= Date.now(),
      ),
      series: {
        ...record,
        alternativeTitles: titles.map((title) => title.title),
      },
      inLibrary: inLibrary.length > 0,
      libraryStatus: inLibrary[0]?.status ?? null,
      notifyNewChapters: inLibrary[0]?.notifyNewChapters ?? null,
      progress,
      chapters: chapterRows.map((chapter) => ({
        id: chapter.id,
        number: chapter.number,
        numberLabel: chapter.numberLabel,
        volume: chapter.volume,
        variant: chapter.variant,
        title: chapter.title,
        publishedAt: chapter.publishedAt,
        read: chapter.readAt !== null,
      })),
      pagination: {
        page: resolvedPage,
        perPage,
        totalItems: progress.total,
        totalPages: Math.ceil(progress.total / perPage),
      },
    };
  }

  async listLibrary(
    userId: string,
    options: LibraryListOptions,
  ): Promise<LibraryPageRecord> {
    const itemFilters = [eq(libraryEntries.userId, userId)];
    if (options.status) {
      itemFilters.push(eq(libraryEntries.status, options.status));
    }
    if (options.query) {
      itemFilters.push(ilike(series.title, `%${options.query}%`));
    }

    const aggregateSelection = {
      entryId: libraryEntries.id,
      status: libraryEntries.status,
      notifyNewChapters: libraryEntries.notifyNewChapters,
      addedAt: libraryEntries.createdAt,
      updatedAt: libraryEntries.updatedAt,
      seriesId: series.id,
      slug: series.slug,
      title: series.title,
      type: series.type,
      seriesStatus: series.status,
      coverUrl: series.coverUrl,
      total: count(chapters.id),
      read: count(chapterProgress.chapterId),
      lastReadAt: sql<Date | null>`max(${chapterProgress.readAt}) filter (where ${chapterProgress.context} = 'USER_ACTION')`,
      latestChapterAt: max(chapters.createdAt),
    } as const;
    const groupBy = [
      libraryEntries.id,
      libraryEntries.status,
      libraryEntries.notifyNewChapters,
      libraryEntries.createdAt,
      libraryEntries.updatedAt,
      series.id,
      series.slug,
      series.title,
      series.type,
      series.status,
      series.coverUrl,
    ] as const;
    const orderBy = (() => {
      switch (options.sort) {
        case "RECENTLY_UPDATED":
          return [
            sql`${max(chapters.createdAt)} desc nulls last`,
            desc(libraryEntries.updatedAt),
          ] as const;
        case "RECENTLY_ADDED":
          return [desc(libraryEntries.createdAt)] as const;
        case "TITLE":
          return [asc(sql`lower(${series.title})`)] as const;
        case "PROGRESS":
          return [
            desc(
              sql`case when count(${chapters.id}) = 0 then 0 else count(${chapterProgress.chapterId})::float / count(${chapters.id}) end`,
            ),
            asc(sql`lower(${series.title})`),
          ] as const;
        case "RECENTLY_READ":
        default:
          return [
            sql`max(${chapterProgress.readAt}) filter (where ${chapterProgress.context} = 'USER_ACTION') desc nulls last`,
            desc(libraryEntries.updatedAt),
          ] as const;
      }
    })();

    const [aggregates, continueAggregates, statusCounts, [filteredCount]] =
      await Promise.all([
        this.db
          .select(aggregateSelection)
          .from(libraryEntries)
          .innerJoin(series, eq(series.id, libraryEntries.seriesId))
          .leftJoin(chapters, eq(chapters.seriesId, series.id))
          .leftJoin(
            chapterProgress,
            and(
              eq(chapterProgress.chapterId, chapters.id),
              eq(chapterProgress.userId, userId),
            ),
          )
          .where(and(...itemFilters))
          .groupBy(...groupBy)
          .orderBy(...orderBy, asc(libraryEntries.id))
          .limit(options.perPage)
          .offset((options.page - 1) * options.perPage),
        this.db
          .select(aggregateSelection)
          .from(libraryEntries)
          .innerJoin(series, eq(series.id, libraryEntries.seriesId))
          .leftJoin(chapters, eq(chapters.seriesId, series.id))
          .leftJoin(
            chapterProgress,
            and(
              eq(chapterProgress.chapterId, chapters.id),
              eq(chapterProgress.userId, userId),
            ),
          )
          .where(
            and(
              eq(libraryEntries.userId, userId),
              eq(libraryEntries.status, "READING"),
            ),
          )
          .groupBy(...groupBy)
          .having(
            sql`count(${chapters.id}) > count(${chapterProgress.chapterId})`,
          )
          .orderBy(
            sql`${max(chapterProgress.readAt)} desc nulls last`,
            desc(libraryEntries.updatedAt),
            asc(libraryEntries.id),
          )
          .limit(4),
        this.db
          .select({ status: libraryEntries.status, value: count() })
          .from(libraryEntries)
          .where(eq(libraryEntries.userId, userId))
          .groupBy(libraryEntries.status),
        this.db
          .select({ value: count() })
          .from(libraryEntries)
          .innerJoin(series, eq(series.id, libraryEntries.seriesId))
          .where(and(...itemFilters)),
      ]);

    const seriesIds = [
      ...new Set(
        [...aggregates, ...continueAggregates].map((item) => item.seriesId),
      ),
    ];
    const nextChapters =
      seriesIds.length === 0
        ? []
        : await this.db
            .selectDistinctOn([chapters.seriesId], {
              seriesId: chapters.seriesId,
              id: chapters.id,
              numberLabel: chapters.numberLabel,
            })
            .from(chapters)
            .leftJoin(
              chapterProgress,
              and(
                eq(chapterProgress.chapterId, chapters.id),
                eq(chapterProgress.userId, userId),
              ),
            )
            .where(
              and(
                inArray(chapters.seriesId, seriesIds),
                isNull(chapterProgress.chapterId),
              ),
            )
            .orderBy(asc(chapters.seriesId), ...canonicalChapterOrder);
    const nextBySeries = new Map(
      nextChapters.map((chapter) => [chapter.seriesId, chapter] as const),
    );
    const toItem = (item: (typeof aggregates)[number]): LibraryItemRecord => {
      const total = Number(item.total);
      const read = Math.min(total, Number(item.read));
      const next = nextBySeries.get(item.seriesId);
      return {
        entryId: item.entryId,
        status: item.status,
        notifyNewChapters: item.notifyNewChapters,
        addedAt: item.addedAt,
        updatedAt: item.updatedAt,
        lastReadAt: item.lastReadAt,
        latestChapterAt: item.latestChapterAt,
        series: {
          id: item.seriesId,
          slug: item.slug,
          title: item.title,
          type: item.type,
          status: item.seriesStatus,
          coverUrl: item.coverUrl,
        },
        progress: {
          read,
          total,
          percentage: percentage(read, total),
          nextChapter: next
            ? { id: next.id, numberLabel: next.numberLabel }
            : null,
        },
        remaining: Math.max(0, total - read),
        isUpToDate: total > 0 && read === total,
      };
    };
    const counts: LibraryCounts = {
      ALL: 0,
      READING: 0,
      PLANNED: 0,
      PAUSED: 0,
      COMPLETED: 0,
      DROPPED: 0,
    };
    for (const row of statusCounts) {
      counts[row.status] = Number(row.value);
      counts.ALL += Number(row.value);
    }
    const totalItems = Number(filteredCount?.value ?? 0);
    return {
      items: aggregates.map(toItem),
      continueReading: continueAggregates.map(toItem),
      counts,
      pagination: {
        page: options.page,
        perPage: options.perPage,
        totalItems,
        totalPages: Math.ceil(totalItems / options.perPage),
      },
    };
  }

  async addToLibrary(
    userId: string,
    seriesId: string,
    status: LibraryStatus = "PLANNED",
  ) {
    return this.db.transaction(async (transaction) => {
      const [existingSeries] = await transaction
        .select({ id: series.id })
        .from(series)
        .where(eq(series.id, seriesId))
        .limit(1);
      if (!existingSeries) return null;

      const [created] = await transaction
        .insert(libraryEntries)
        .values({
          userId,
          seriesId,
          status,
          notifyNewChapters: defaultNewChapterNotifications(status),
        })
        .onConflictDoNothing({
          target: [libraryEntries.userId, libraryEntries.seriesId],
        })
        .returning();

      if (created) {
        await transaction.insert(readingActivityEvents).values({
          userId,
          seriesId,
          type: "LIBRARY_ADDED",
          metadata: { status },
        });
        return created;
      }
      const [existing] = await transaction
        .select()
        .from(libraryEntries)
        .where(
          and(
            eq(libraryEntries.userId, userId),
            eq(libraryEntries.seriesId, seriesId),
          ),
        )
        .limit(1);
      return existing ?? null;
    });
  }

  async updateLibraryStatus(
    userId: string,
    seriesId: string,
    status: LibraryStatus,
  ) {
    return this.db.transaction(async (transaction) => {
      const [existing] = await transaction
        .select({
          status: libraryEntries.status,
          notifyNewChapters: libraryEntries.notifyNewChapters,
        })
        .from(libraryEntries)
        .where(
          and(
            eq(libraryEntries.userId, userId),
            eq(libraryEntries.seriesId, seriesId),
          ),
        )
        .limit(1);
      if (!existing) return null;
      if (existing.status === status) return existing;

      const [updated] = await transaction
        .update(libraryEntries)
        .set({
          status,
          notifyNewChapters: defaultNewChapterNotifications(status),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(libraryEntries.userId, userId),
            eq(libraryEntries.seriesId, seriesId),
          ),
        )
        .returning({
          status: libraryEntries.status,
          notifyNewChapters: libraryEntries.notifyNewChapters,
        });
      if (updated) {
        await transaction.insert(readingActivityEvents).values({
          userId,
          seriesId,
          type: "LIBRARY_STATUS_CHANGED",
          metadata: { from: existing.status, to: status },
        });
      }
      return updated ?? null;
    });
  }

  async removeFromLibrary(userId: string, seriesId: string) {
    const removed = await this.db
      .delete(libraryEntries)
      .where(
        and(
          eq(libraryEntries.userId, userId),
          eq(libraryEntries.seriesId, seriesId),
        ),
      )
      .returning({ id: libraryEntries.id });
    return removed.length > 0;
  }

  async setNewChapterNotifications(
    userId: string,
    seriesId: string,
    enabled: boolean,
  ) {
    const [updated] = await this.db
      .update(libraryEntries)
      .set({ notifyNewChapters: enabled, updatedAt: new Date() })
      .where(
        and(
          eq(libraryEntries.userId, userId),
          eq(libraryEntries.seriesId, seriesId),
        ),
      )
      .returning({ notifyNewChapters: libraryEntries.notifyNewChapters });
    return updated ?? null;
  }

  async setChapterRead(userId: string, chapterId: string, read: boolean) {
    return this.db.transaction(async (transaction) => {
      const [chapter] = await transaction
        .select({ seriesId: chapters.seriesId })
        .from(chapters)
        .where(eq(chapters.id, chapterId))
        .limit(1);
      if (!chapter) return null;

      if (read) {
        const [createdEntry] = await transaction
          .insert(libraryEntries)
          .values({
            userId,
            seriesId: chapter.seriesId,
            status: "READING",
            notifyNewChapters: true,
          })
          .onConflictDoNothing({
            target: [libraryEntries.userId, libraryEntries.seriesId],
          })
          .returning({ id: libraryEntries.id });
        if (createdEntry) {
          await transaction.insert(readingActivityEvents).values({
            userId,
            seriesId: chapter.seriesId,
            type: "LIBRARY_ADDED",
            metadata: { status: "READING" },
          });
        }
        await transaction
          .update(libraryEntries)
          .set({
            status: "READING",
            notifyNewChapters: true,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(libraryEntries.userId, userId),
              eq(libraryEntries.seriesId, chapter.seriesId),
              eq(libraryEntries.status, "PLANNED"),
            ),
          );
        const inserted = await transaction
          .insert(chapterProgress)
          .values({ userId, chapterId })
          .onConflictDoNothing({
            target: [chapterProgress.userId, chapterProgress.chapterId],
          })
          .returning({ chapterId: chapterProgress.chapterId });
        if (inserted.length > 0) {
          await transaction.insert(readingActivityEvents).values({
            userId,
            seriesId: chapter.seriesId,
            chapterId,
            type: "CHAPTER_PROGRESS_SET",
            chapterCount: 1,
            metadata: { read: true },
          });
        }
      } else {
        const removed = await transaction
          .delete(chapterProgress)
          .where(
            and(
              eq(chapterProgress.userId, userId),
              eq(chapterProgress.chapterId, chapterId),
            ),
          )
          .returning({ chapterId: chapterProgress.chapterId });
        if (removed.length > 0) {
          await transaction.insert(readingActivityEvents).values({
            userId,
            seriesId: chapter.seriesId,
            chapterId,
            type: "CHAPTER_PROGRESS_SET",
            chapterCount: -1,
            metadata: { read: false },
          });
        }
      }

      const [entry] = await transaction
        .select({ status: libraryEntries.status })
        .from(libraryEntries)
        .where(
          and(
            eq(libraryEntries.userId, userId),
            eq(libraryEntries.seriesId, chapter.seriesId),
          ),
        )
        .limit(1);
      return { seriesId: chapter.seriesId, status: entry?.status ?? null };
    });
  }

  async readThrough(userId: string, seriesId: string, chapterId: string) {
    return this.db.transaction(async (transaction) => {
      const ordered = await transaction
        .select({ id: chapters.id })
        .from(chapters)
        .where(eq(chapters.seriesId, seriesId))
        .orderBy(...canonicalChapterOrder);
      const targetIndex = ordered.findIndex(
        (chapter) => chapter.id === chapterId,
      );
      if (targetIndex < 0) return null;

      const [createdEntry] = await transaction
        .insert(libraryEntries)
        .values({
          userId,
          seriesId,
          status: "READING",
          notifyNewChapters: true,
        })
        .onConflictDoNothing({
          target: [libraryEntries.userId, libraryEntries.seriesId],
        })
        .returning({ id: libraryEntries.id });
      if (createdEntry) {
        await transaction.insert(readingActivityEvents).values({
          userId,
          seriesId,
          type: "LIBRARY_ADDED",
          metadata: { status: "READING" },
        });
      }
      await transaction
        .update(libraryEntries)
        .set({
          status: "READING",
          notifyNewChapters: true,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(libraryEntries.userId, userId),
            eq(libraryEntries.seriesId, seriesId),
            eq(libraryEntries.status, "PLANNED"),
          ),
        );

      const values = ordered.slice(0, targetIndex + 1).map((chapter) => ({
        userId,
        chapterId: chapter.id,
      }));
      if (values.length > 0) {
        const inserted = await transaction
          .insert(chapterProgress)
          .values(values)
          .onConflictDoNothing()
          .returning({ chapterId: chapterProgress.chapterId });
        if (inserted.length > 0) {
          await transaction.insert(readingActivityEvents).values({
            userId,
            seriesId,
            chapterId,
            type: "CHAPTERS_MARKED_READ_THROUGH",
            chapterCount: inserted.length,
            metadata: { targetChapterId: chapterId },
          });
        }
      }

      const [entry] = await transaction
        .select({ status: libraryEntries.status })
        .from(libraryEntries)
        .where(
          and(
            eq(libraryEntries.userId, userId),
            eq(libraryEntries.seriesId, seriesId),
          ),
        )
        .limit(1);
      return { markedThrough: values.length, status: entry?.status ?? null };
    });
  }

  async searchChapters(
    seriesId: string,
    query: string,
    limit: number,
  ): Promise<readonly ChapterPickerRecord[]> {
    const normalized = query.trim();
    return this.db
      .select({
        id: chapters.id,
        numberLabel: chapters.numberLabel,
        title: chapters.title,
        volume: chapters.volume,
      })
      .from(chapters)
      .where(
        and(
          eq(chapters.seriesId, seriesId),
          normalized
            ? or(
                ilike(chapters.numberLabel, `%${normalized}%`),
                ilike(chapters.title, `%${normalized}%`),
              )
            : undefined,
        ),
      )
      .orderBy(...canonicalChapterOrder)
      .limit(limit);
  }

  async setInitialProgress(
    userId: string,
    seriesId: string,
    mode: InitialProgressMode,
    targetChapterId: string | null,
  ): Promise<InitialProgressResult | null> {
    return this.db.transaction(async (transaction) => {
      const [catalogSeries] = await transaction
        .select({ status: series.status })
        .from(series)
        .where(eq(series.id, seriesId))
        .limit(1);
      if (!catalogSeries) return null;

      const ordered = await transaction
        .select({ id: chapters.id })
        .from(chapters)
        .where(eq(chapters.seriesId, seriesId))
        .orderBy(...canonicalChapterOrder);
      const targetIndex =
        mode === "PLANNED"
          ? -1
          : mode === "FINISHED"
            ? ordered.length - 1
            : ordered.findIndex((chapter) => chapter.id === targetChapterId);

      if (mode !== "PLANNED" && targetIndex < 0) {
        return {
          ready: false,
          markedThrough: 0,
          status: "PLANNED",
          notifyNewChapters: false,
          targetChapterId: null,
        };
      }

      const status = resolveInitialProgressStatus(mode, catalogSeries.status);
      const notifyNewChapters = defaultNewChapterNotifications(status);

      await transaction
        .insert(libraryEntries)
        .values({ userId, seriesId, status, notifyNewChapters })
        .onConflictDoUpdate({
          target: [libraryEntries.userId, libraryEntries.seriesId],
          set: { status, notifyNewChapters, updatedAt: new Date() },
        });

      if (ordered.length > 0) {
        await transaction.delete(chapterProgress).where(
          and(
            eq(chapterProgress.userId, userId),
            inArray(
              chapterProgress.chapterId,
              ordered.map((chapter) => chapter.id),
            ),
          ),
        );
      }

      const selected =
        targetIndex >= 0 ? ordered.slice(0, targetIndex + 1) : [];
      if (selected.length > 0) {
        await transaction.insert(chapterProgress).values(
          selected.map((chapter) => ({
            userId,
            chapterId: chapter.id,
            context: "INITIAL_PROGRESS" as const,
          })),
        );
      }

      const resolvedTarget = selected.at(-1)?.id ?? null;
      await transaction.insert(readingActivityEvents).values({
        userId,
        seriesId,
        chapterId: resolvedTarget,
        type: "INITIAL_PROGRESS_SET",
        chapterCount: selected.length,
        metadata: {
          mode,
          catalogStatus: catalogSeries.status,
          targetChapterId: resolvedTarget,
        },
      });

      return {
        ready: true,
        markedThrough: selected.length,
        status,
        notifyNewChapters,
        targetChapterId: resolvedTarget,
      };
    });
  }

  async getProgress(
    userId: string | null,
    seriesId: string,
  ): Promise<ProgressSnapshot> {
    const [aggregate] = await this.db
      .select({
        total: count(chapters.id),
        read: userId ? count(chapterProgress.chapterId) : sql<number>`0`,
      })
      .from(chapters)
      .leftJoin(
        chapterProgress,
        userId
          ? and(
              eq(chapterProgress.chapterId, chapters.id),
              eq(chapterProgress.userId, userId),
            )
          : sql`false`,
      )
      .where(eq(chapters.seriesId, seriesId));

    const nextRows = userId
      ? await this.db
          .select({ id: chapters.id, numberLabel: chapters.numberLabel })
          .from(chapters)
          .leftJoin(
            chapterProgress,
            and(
              eq(chapterProgress.chapterId, chapters.id),
              eq(chapterProgress.userId, userId),
            ),
          )
          .where(
            and(
              eq(chapters.seriesId, seriesId),
              isNull(chapterProgress.chapterId),
            ),
          )
          .orderBy(...canonicalChapterOrder)
          .limit(1)
      : [];

    const total = Number(aggregate?.total ?? 0);
    const read = Number(aggregate?.read ?? 0);
    const next = nextRows[0];
    return {
      read,
      total,
      percentage: percentage(read, total),
      nextChapter: next ? { id: next.id, numberLabel: next.numberLabel } : null,
    };
  }
}
