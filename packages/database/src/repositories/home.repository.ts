import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  notInArray,
  sql,
} from "drizzle-orm";

import type { Database } from "../client.js";
import { ActivityRepository } from "./activity.repository.js";
import {
  chapterProgress,
  chapters,
  libraryEntries,
  series,
} from "../schema/index.js";
import type { ActivityDateSource } from "@dokja/domain";

export const HOME_LIMITS = {
  continueReading: 5,
  newChapters: 5,
  planned: 4,
  recentlyRead: 5,
  upToDate: 8,
} as const;

export type HomeSeriesRecord = Readonly<{
  id: string;
  slug: string;
  title: string;
  type: (typeof series.$inferSelect)["type"];
  status: (typeof series.$inferSelect)["status"];
  coverUrl: string | null;
}>;

export type HomeChapterRecord = Readonly<{
  id: string;
  numberLabel: string;
}>;

export type HomeDashboardRecord = Readonly<{
  libraryCount: number;
  continueReading: readonly Readonly<{
    series: HomeSeriesRecord;
    progress: Readonly<{
      read: number;
      total: number;
      percentage: number;
    }>;
    nextChapter: HomeChapterRecord;
    lastReadAt: Date | null;
  }>[];
  newChapters: readonly Readonly<{
    series: HomeSeriesRecord;
    count: number;
    firstChapter: HomeChapterRecord;
    lastChapter: HomeChapterRecord;
    activityAt: Date;
    dateSource: ActivityDateSource;
  }>[];
  upToDate: readonly Readonly<{
    series: HomeSeriesRecord;
    lastReadAt: Date | null;
  }>[];
  recentlyRead: readonly Readonly<{
    series: HomeSeriesRecord;
    lastReadChapter: HomeChapterRecord;
    readAt: Date;
  }>[];
  planned: readonly Readonly<{
    series: HomeSeriesRecord;
    addedAt: Date;
  }>[];
}>;

const aggregateGroupBy = [
  series.id,
  series.slug,
  series.title,
  series.type,
  series.status,
  series.coverUrl,
] as const;

function percentage(read: number, total: number) {
  if (total === 0) return 0;
  return Math.round((read / total) * 1_000) / 10;
}

function seriesRecord(row: {
  seriesId: string;
  slug: string;
  title: string;
  type: HomeSeriesRecord["type"];
  seriesStatus: HomeSeriesRecord["status"];
  coverUrl: string | null;
}): HomeSeriesRecord {
  return {
    id: row.seriesId,
    slug: row.slug,
    title: row.title,
    type: row.type,
    status: row.seriesStatus,
    coverUrl: row.coverUrl,
  };
}

export class HomeRepository {
  constructor(private readonly db: Database) {}

  async getDashboard(userId: string): Promise<HomeDashboardRecord> {
    const aggregateSelection = {
      seriesId: series.id,
      slug: series.slug,
      title: series.title,
      type: series.type,
      seriesStatus: series.status,
      coverUrl: series.coverUrl,
      total: count(chapters.id),
      read: count(chapterProgress.chapterId),
      lastReadAt: sql<Date | null>`max(${chapterProgress.readAt}) filter (where ${chapterProgress.context} = 'USER_ACTION')`,
    } as const;
    const nextChapter = sql<HomeChapterRecord | null>`(
      select json_build_object(
        'id', candidate.id,
        'numberLabel', candidate.number_label
      )
      from chapters candidate
      where candidate.series_id = ${series.id}
        and not exists (
          select 1
          from chapter_progress progress
          where progress.user_id = ${userId}::uuid
            and progress.chapter_id = candidate.id
        )
      order by
        candidate.number asc,
        length(candidate.number_label) asc,
        candidate.number_label asc,
        candidate.volume asc nulls first,
        candidate.variant asc,
        candidate.id asc
      limit 1
    )`;

    const [
      continueRows,
      upToDateRows,
      recentActivity,
      plannedRows,
      [libraryTotal],
    ] = await Promise.all([
      this.db
        .select({ ...aggregateSelection, nextChapter })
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
        .groupBy(...aggregateGroupBy, libraryEntries.updatedAt)
        .having(
          sql`count(${chapters.id}) > count(${chapterProgress.chapterId})`,
        )
        .orderBy(
          sql`max(${chapterProgress.readAt}) filter (where ${chapterProgress.context} = 'USER_ACTION') desc nulls last`,
          desc(libraryEntries.updatedAt),
          asc(series.id),
        )
        .limit(HOME_LIMITS.continueReading),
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
            inArray(series.status, ["ONGOING", "HIATUS"]),
          ),
        )
        .groupBy(...aggregateGroupBy, libraryEntries.updatedAt)
        .having(
          sql`count(${chapters.id}) > 0 and count(${chapters.id}) = count(${chapterProgress.chapterId})`,
        )
        .orderBy(
          sql`max(${chapterProgress.readAt}) filter (where ${chapterProgress.context} = 'USER_ACTION') desc nulls last`,
          desc(libraryEntries.updatedAt),
          asc(series.id),
        )
        .limit(HOME_LIMITS.upToDate),
      new ActivityRepository(this.db).list({
        scope: "FOLLOWING",
        type: null,
        cursor: null,
        limit: HOME_LIMITS.newChapters,
        userId,
        unreadOnly: true,
      }),
      this.db
        .select({
          seriesId: series.id,
          slug: series.slug,
          title: series.title,
          type: series.type,
          seriesStatus: series.status,
          coverUrl: series.coverUrl,
          addedAt: libraryEntries.createdAt,
        })
        .from(libraryEntries)
        .innerJoin(series, eq(series.id, libraryEntries.seriesId))
        .where(
          and(
            eq(libraryEntries.userId, userId),
            eq(libraryEntries.status, "PLANNED"),
          ),
        )
        .orderBy(desc(libraryEntries.createdAt), asc(libraryEntries.id))
        .limit(HOME_LIMITS.planned),
      this.db
        .select({ value: count() })
        .from(libraryEntries)
        .where(eq(libraryEntries.userId, userId)),
    ]);

    const continueReading = continueRows.flatMap((row) => {
      if (!row.nextChapter) return [];
      const total = Number(row.total);
      const read = Math.min(total, Number(row.read));
      return [
        {
          series: seriesRecord(row),
          progress: { read, total, percentage: percentage(read, total) },
          nextChapter: row.nextChapter,
          lastReadAt: row.lastReadAt,
        },
      ];
    });
    const continueSeriesIds = continueReading.map(({ series }) => series.id);

    const latestRead = this.db.$with("latest_read").as(
      this.db
        .selectDistinctOn([chapters.seriesId], {
          seriesId: chapters.seriesId,
          chapterId: chapters.id,
          numberLabel: chapters.numberLabel,
          readAt: chapterProgress.readAt,
        })
        .from(chapterProgress)
        .innerJoin(chapters, eq(chapters.id, chapterProgress.chapterId))
        .where(
          and(
            eq(chapterProgress.userId, userId),
            eq(chapterProgress.context, "USER_ACTION"),
          ),
        )
        .orderBy(
          asc(chapters.seriesId),
          desc(chapterProgress.readAt),
          desc(chapterProgress.chapterId),
        ),
    );
    const recentFilters = [
      eq(libraryEntries.userId, userId),
      ...(continueSeriesIds.length
        ? [notInArray(latestRead.seriesId, continueSeriesIds)]
        : []),
    ];
    const recentlyReadRows = await this.db
      .with(latestRead)
      .select({
        seriesId: series.id,
        slug: series.slug,
        title: series.title,
        type: series.type,
        seriesStatus: series.status,
        coverUrl: series.coverUrl,
        chapterId: latestRead.chapterId,
        numberLabel: latestRead.numberLabel,
        readAt: latestRead.readAt,
      })
      .from(latestRead)
      .innerJoin(series, eq(series.id, latestRead.seriesId))
      .innerJoin(
        libraryEntries,
        and(
          eq(libraryEntries.seriesId, latestRead.seriesId),
          eq(libraryEntries.userId, userId),
        ),
      )
      .where(and(...recentFilters))
      .orderBy(desc(latestRead.readAt), asc(series.id))
      .limit(HOME_LIMITS.recentlyRead);

    return {
      libraryCount: Number(libraryTotal?.value ?? 0),
      continueReading,
      newChapters: recentActivity.items.flatMap((item) => {
        const firstChapter = item.chapters[0];
        const lastChapter = item.chapters.at(-1);
        return firstChapter && lastChapter
          ? [
              {
                series: item.series,
                count: item.chapters.length,
                firstChapter: {
                  id: firstChapter.id,
                  numberLabel: firstChapter.numberLabel,
                },
                lastChapter: {
                  id: lastChapter.id,
                  numberLabel: lastChapter.numberLabel,
                },
                activityAt: item.activityAt,
                dateSource: item.dateSource,
              },
            ]
          : [];
      }),
      upToDate: upToDateRows.map((row) => ({
        series: seriesRecord(row),
        lastReadAt: row.lastReadAt,
      })),
      recentlyRead: recentlyReadRows.map((row) => ({
        series: seriesRecord(row),
        lastReadChapter: {
          id: row.chapterId,
          numberLabel: row.numberLabel,
        },
        readAt: row.readAt,
      })),
      planned: plannedRows.map((row) => ({
        series: seriesRecord(row),
        addedAt: row.addedAt,
      })),
    };
  }
}
