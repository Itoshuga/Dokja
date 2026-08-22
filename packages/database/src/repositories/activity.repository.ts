import { Buffer } from "node:buffer";

import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import type { ActivityDateSource, SeriesType } from "@dokja/domain";

import type { Database } from "../client.js";
import { chapterDiscoveries } from "../schema/activity.js";
import { chapters, series } from "../schema/catalog.js";
import { chapterProgress, libraryEntries } from "../schema/user-data.js";

export const ACTIVITY_SCOPES = ["FOLLOWING", "ALL"] as const;
export const ACTIVITY_TYPES = ["MANGA", "MANHWA", "MANHUA"] as const;

export type ActivityScope = (typeof ACTIVITY_SCOPES)[number];
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export type ActivityChapterRecord = Readonly<{
  id: string;
  numberLabel: string;
  read: boolean | null;
}>;

export type ActivityItemRecord = Readonly<{
  id: string;
  series: Readonly<{
    id: string;
    slug: string;
    title: string;
    type: SeriesType;
    status: (typeof series.$inferSelect)["status"];
    coverUrl: string | null;
  }>;
  chapters: readonly ActivityChapterRecord[];
  activityAt: Date;
  dateSource: ActivityDateSource;
  allRead: boolean | null;
}>;

export type ActivityPageRecord = Readonly<{
  items: readonly ActivityItemRecord[];
  nextCursor: string | null;
}>;

export type ActivityListOptions = Readonly<{
  scope: ActivityScope;
  type: ActivityType | null;
  cursor: string | null;
  limit: number;
  userId: string | null;
  unreadOnly?: boolean;
}>;

type ActivityCursor = Readonly<{
  activityAt: Date;
  batchId: string;
  dateSource: ActivityDateSource;
  seriesId: string;
}>;

type ActivityGroupRow = Readonly<{
  batchId: string;
  activityAt: Date;
  dateSource: ActivityDateSource;
  seriesId: string;
  slug: string;
  title: string;
  type: SeriesType;
  seriesStatus: (typeof series.$inferSelect)["status"];
  coverUrl: string | null;
  chapters: readonly ActivityChapterRecord[];
  allRead: boolean | null;
}>;

export class InvalidActivityCursorError extends Error {
  constructor() {
    super("Le curseur Activity est invalide.");
  }
}

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function encodeCursor(cursor: ActivityCursor) {
  return Buffer.from(
    JSON.stringify({
      activityAt: cursor.activityAt.toISOString(),
      batchId: cursor.batchId,
      dateSource: cursor.dateSource,
      seriesId: cursor.seriesId,
    }),
  ).toString("base64url");
}

function decodeCursor(value: string | null): ActivityCursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString()) as {
      activityAt?: unknown;
      batchId?: unknown;
      dateSource?: unknown;
      seriesId?: unknown;
    };
    const activityAt =
      typeof parsed.activityAt === "string"
        ? new Date(parsed.activityAt)
        : null;
    if (
      !activityAt ||
      Number.isNaN(activityAt.getTime()) ||
      typeof parsed.batchId !== "string" ||
      !uuidPattern.test(parsed.batchId) ||
      (parsed.dateSource !== "PUBLISHED" &&
        parsed.dateSource !== "DISCOVERED") ||
      typeof parsed.seriesId !== "string" ||
      !uuidPattern.test(parsed.seriesId)
    ) {
      throw new InvalidActivityCursorError();
    }
    return {
      activityAt,
      batchId: parsed.batchId,
      dateSource: parsed.dateSource,
      seriesId: parsed.seriesId,
    };
  } catch (error) {
    if (error instanceof InvalidActivityCursorError) throw error;
    throw new InvalidActivityCursorError();
  }
}

function cursorFilter(cursor: ActivityCursor | null) {
  if (!cursor) return undefined;
  return or(
    lt(chapterDiscoveries.activityAt, cursor.activityAt),
    and(
      eq(chapterDiscoveries.activityAt, cursor.activityAt),
      lt(chapterDiscoveries.batchId, cursor.batchId),
    ),
    and(
      eq(chapterDiscoveries.activityAt, cursor.activityAt),
      eq(chapterDiscoveries.batchId, cursor.batchId),
      lt(chapterDiscoveries.dateSource, cursor.dateSource),
    ),
    and(
      eq(chapterDiscoveries.activityAt, cursor.activityAt),
      eq(chapterDiscoveries.batchId, cursor.batchId),
      eq(chapterDiscoveries.dateSource, cursor.dateSource),
      lt(chapterDiscoveries.seriesId, cursor.seriesId),
    ),
  );
}

const activityGroupBy = [
  chapterDiscoveries.batchId,
  chapterDiscoveries.activityAt,
  chapterDiscoveries.dateSource,
  series.id,
  series.slug,
  series.title,
  series.type,
  series.status,
  series.coverUrl,
] as const;

const canonicalChapterJsonOrder = sql`
  ${chapters.number} asc,
  length(${chapters.numberLabel}) asc,
  ${chapters.numberLabel} asc,
  ${chapters.volume} asc nulls first,
  ${chapters.variant} asc,
  ${chapters.id} asc
`;

function toPage(rows: readonly ActivityGroupRow[], limit: number) {
  const hasMore = rows.length > limit;
  const visible = hasMore ? rows.slice(0, limit) : rows;
  const last = visible.at(-1);
  return {
    items: visible.map((row) => ({
      id: encodeCursor(row),
      series: {
        id: row.seriesId,
        slug: row.slug,
        title: row.title,
        type: row.type,
        status: row.seriesStatus,
        coverUrl: row.coverUrl,
      },
      chapters: row.chapters,
      activityAt: row.activityAt,
      dateSource: row.dateSource,
      allRead: row.allRead,
    })),
    nextCursor:
      hasMore && last
        ? encodeCursor({
            activityAt: last.activityAt,
            batchId: last.batchId,
            dateSource: last.dateSource,
            seriesId: last.seriesId,
          })
        : null,
  } satisfies ActivityPageRecord;
}

export class ActivityRepository {
  constructor(private readonly db: Database) {}

  async list(options: ActivityListOptions): Promise<ActivityPageRecord> {
    const cursor = decodeCursor(options.cursor);
    if (options.scope === "FOLLOWING") {
      if (!options.userId) {
        throw new Error("Le scope FOLLOWING exige un utilisateur authentifié.");
      }
      return this.listFollowing(options, cursor);
    }
    return this.listAll(options, cursor);
  }

  private async listFollowing(
    options: ActivityListOptions,
    cursor: ActivityCursor | null,
  ) {
    const userId = options.userId;
    if (!userId) throw new Error("Utilisateur Activity manquant.");
    const filters = [
      or(
        eq(libraryEntries.status, "READING"),
        eq(libraryEntries.notifyNewChapters, true),
      ),
      cursorFilter(cursor),
      options.type ? eq(series.type, options.type) : undefined,
      options.unreadOnly ? isNull(chapterProgress.chapterId) : undefined,
    ].filter((value) => value !== undefined);

    const rows = await this.db
      .select({
        batchId: chapterDiscoveries.batchId,
        activityAt: chapterDiscoveries.activityAt,
        dateSource: chapterDiscoveries.dateSource,
        seriesId: series.id,
        slug: series.slug,
        title: series.title,
        type: series.type,
        seriesStatus: series.status,
        coverUrl: series.coverUrl,
        chapters: sql<readonly ActivityChapterRecord[]>`json_agg(
          json_build_object(
            'id', ${chapters.id},
            'numberLabel', ${chapters.numberLabel},
            'read', ${chapterProgress.chapterId} is not null
          ) order by ${canonicalChapterJsonOrder}
        )`,
        allRead: sql<boolean>`bool_and(${chapterProgress.chapterId} is not null)`,
      })
      .from(chapterDiscoveries)
      .innerJoin(chapters, eq(chapters.id, chapterDiscoveries.chapterId))
      .innerJoin(series, eq(series.id, chapterDiscoveries.seriesId))
      .innerJoin(
        libraryEntries,
        and(
          eq(libraryEntries.seriesId, chapterDiscoveries.seriesId),
          eq(libraryEntries.userId, userId),
        ),
      )
      .leftJoin(
        chapterProgress,
        and(
          eq(chapterProgress.chapterId, chapterDiscoveries.chapterId),
          eq(chapterProgress.userId, userId),
        ),
      )
      .where(and(...filters))
      .groupBy(...activityGroupBy)
      .orderBy(
        sql`${chapterDiscoveries.activityAt} desc nulls last`,
        sql`${chapterDiscoveries.batchId} desc nulls last`,
        sql`${chapterDiscoveries.dateSource} desc nulls last`,
        sql`${series.id} desc nulls last`,
      )
      .limit(options.limit + 1);

    return toPage(rows, options.limit);
  }

  private async listAll(
    options: ActivityListOptions,
    cursor: ActivityCursor | null,
  ) {
    const filters = [
      cursorFilter(cursor),
      options.type ? eq(series.type, options.type) : undefined,
    ].filter((value) => value !== undefined);
    const rows = await this.db
      .select({
        batchId: chapterDiscoveries.batchId,
        activityAt: chapterDiscoveries.activityAt,
        dateSource: chapterDiscoveries.dateSource,
        seriesId: series.id,
        slug: series.slug,
        title: series.title,
        type: series.type,
        seriesStatus: series.status,
        coverUrl: series.coverUrl,
        chapters: sql<readonly ActivityChapterRecord[]>`json_agg(
          json_build_object(
            'id', ${chapters.id},
            'numberLabel', ${chapters.numberLabel},
            'read', null
          ) order by ${canonicalChapterJsonOrder}
        )`,
        allRead: sql<boolean | null>`null`,
      })
      .from(chapterDiscoveries)
      .innerJoin(chapters, eq(chapters.id, chapterDiscoveries.chapterId))
      .innerJoin(series, eq(series.id, chapterDiscoveries.seriesId))
      .where(and(...filters))
      .groupBy(...activityGroupBy)
      .orderBy(
        sql`${chapterDiscoveries.activityAt} desc nulls last`,
        sql`${chapterDiscoveries.batchId} desc nulls last`,
        sql`${chapterDiscoveries.dateSource} desc nulls last`,
        sql`${series.id} desc nulls last`,
      )
      .limit(options.limit + 1);

    return toPage(rows, options.limit);
  }
}
