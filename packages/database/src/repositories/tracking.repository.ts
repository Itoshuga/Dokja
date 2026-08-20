import { and, asc, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import type { Database } from "../client.js";
import {
  chapterProgress,
  chapters,
  libraryEntries,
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
  addedAt: Date;
  series: Readonly<{
    id: string;
    slug: string;
    title: string;
    type: (typeof series.$inferSelect)["type"];
    coverUrl: string | null;
  }>;
  progress: ProgressSnapshot;
}>;

function percentage(read: number, total: number) {
  if (total === 0) return 0;
  return Math.round((read / total) * 1_000) / 10;
}

export class TrackingRepository {
  constructor(private readonly db: Database) {}

  async findSeriesBySlug(
    slug: string,
    userId: string | null,
    page: number,
    perPage: number,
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
              .offset((page - 1) * perPage)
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
              .offset((page - 1) * perPage),
        userId
          ? this.db
              .select({ id: libraryEntries.id })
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
        page,
        perPage,
        totalItems: progress.total,
        totalPages: Math.ceil(progress.total / perPage),
      },
    };
  }

  async listLibrary(userId: string): Promise<readonly LibraryItemRecord[]> {
    const aggregates = await this.db
      .select({
        entryId: libraryEntries.id,
        status: libraryEntries.status,
        addedAt: libraryEntries.createdAt,
        seriesId: series.id,
        slug: series.slug,
        title: series.title,
        type: series.type,
        coverUrl: series.coverUrl,
        total: count(chapters.id),
        read: count(chapterProgress.chapterId),
      })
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
      .where(eq(libraryEntries.userId, userId))
      .groupBy(
        libraryEntries.id,
        libraryEntries.status,
        libraryEntries.createdAt,
        libraryEntries.updatedAt,
        series.id,
        series.slug,
        series.title,
        series.type,
        series.coverUrl,
      )
      .orderBy(desc(libraryEntries.updatedAt));

    const seriesIds = aggregates.map((item) => item.seriesId);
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

    return aggregates.map((item) => {
      const total = Number(item.total);
      const read = Number(item.read);
      const next = nextBySeries.get(item.seriesId);

      return {
        entryId: item.entryId,
        status: item.status,
        addedAt: item.addedAt,
        series: {
          id: item.seriesId,
          slug: item.slug,
          title: item.title,
          type: item.type,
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
      };
    });
  }

  async addToLibrary(userId: string, seriesId: string) {
    return this.db.transaction(async (transaction) => {
      const [existingSeries] = await transaction
        .select({ id: series.id })
        .from(series)
        .where(eq(series.id, seriesId))
        .limit(1);
      if (!existingSeries) return null;

      const [created] = await transaction
        .insert(libraryEntries)
        .values({ userId, seriesId, status: "READING" })
        .onConflictDoNothing({
          target: [libraryEntries.userId, libraryEntries.seriesId],
        })
        .returning();

      if (created) return created;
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

  async setChapterRead(userId: string, chapterId: string, read: boolean) {
    return this.db.transaction(async (transaction) => {
      const [chapter] = await transaction
        .select({ seriesId: chapters.seriesId })
        .from(chapters)
        .where(eq(chapters.id, chapterId))
        .limit(1);
      if (!chapter) return null;

      if (read) {
        await transaction
          .insert(libraryEntries)
          .values({ userId, seriesId: chapter.seriesId, status: "READING" })
          .onConflictDoNothing({
            target: [libraryEntries.userId, libraryEntries.seriesId],
          });
        await transaction
          .insert(chapterProgress)
          .values({ userId, chapterId })
          .onConflictDoNothing({
            target: [chapterProgress.userId, chapterProgress.chapterId],
          });
      } else {
        await transaction
          .delete(chapterProgress)
          .where(
            and(
              eq(chapterProgress.userId, userId),
              eq(chapterProgress.chapterId, chapterId),
            ),
          );
      }

      return chapter.seriesId;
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

      await transaction
        .insert(libraryEntries)
        .values({ userId, seriesId, status: "READING" })
        .onConflictDoNothing({
          target: [libraryEntries.userId, libraryEntries.seriesId],
        });

      const values = ordered.slice(0, targetIndex + 1).map((chapter) => ({
        userId,
        chapterId: chapter.id,
      }));
      if (values.length > 0) {
        await transaction
          .insert(chapterProgress)
          .values(values)
          .onConflictDoNothing();
      }

      return { markedThrough: values.length };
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
