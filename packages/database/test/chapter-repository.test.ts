import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import type { CanonicalReleaseCandidate, ResolvedChapter } from "@dokja/domain";

import type { Database } from "../src/client.js";
import { ChapterRepository } from "../src/repositories/chapter.repository.js";
import { chapterDiscoveries } from "../src/schema/activity.js";
import {
  chapters,
  releases,
  series,
  seriesSources,
} from "../src/schema/catalog.js";
import { outboxEvents } from "../src/schema/notifications.js";

type ChapterRow = typeof chapters.$inferSelect;
type ReleaseRow = typeof releases.$inferSelect;
type SeriesRow = typeof series.$inferSelect;
type SourceRow = typeof seriesSources.$inferSelect;
type OutboxRow = typeof outboxEvents.$inferSelect;
type DiscoveryRow = typeof chapterDiscoveries.$inferSelect;

const seriesId = "00000000-0000-4000-8000-000000000001";

class InMemoryChapterDatabase {
  private chapterRows = new Map<string, ChapterRow>();
  private releaseRows = new Map<string, ReleaseRow>();
  private outboxRows = new Map<string, OutboxRow>();
  private discoveryRows = new Map<string, DiscoveryRow>();
  private lock: Promise<void> = Promise.resolve();
  private lastChapterKey = "";
  private lastOutboxKey = "";
  private readonly seriesRow: SeriesRow;
  private readonly sourceRow: SourceRow;

  seriesExists = true;
  sourceExists = true;
  failReleaseExternalId: string | null = null;
  transactionCount = 0;

  constructor() {
    const now = new Date("2026-08-20T00:00:00.000Z");
    this.seriesRow = {
      id: seriesId,
      slug: "solo-leveling-mu-15180124327",
      title: "Solo Leveling",
      description: null,
      type: "MANHWA",
      status: "COMPLETED",
      originalLanguage: "ko",
      publicationYear: 2018,
      coverUrl: null,
      createdAt: now,
      updatedAt: now,
    };
    this.sourceRow = {
      id: randomUUID(),
      seriesId,
      provider: "MANGA_UPDATES",
      externalId: "15180124327",
      externalUrl: null,
      rawData: null,
      lastSyncedAt: null,
      nextSyncAt: now,
      lastSyncStatus: "NEVER_SYNCED",
      lastSyncAttemptAt: null,
      lastSyncError: null,
      consecutiveSyncFailures: 0,
      createdAt: now,
      updatedAt: now,
    };
  }

  readonly db = {
    select: () => ({
      from: (table: unknown) => {
        if (table === series) {
          return {
            leftJoin: () => ({
              where: () => ({
                limit: async () => {
                  if (!this.seriesExists) return [];
                  return [
                    {
                      seriesId,
                      externalId: this.sourceExists
                        ? this.sourceRow.externalId
                        : null,
                    },
                  ];
                },
              }),
            }),
          };
        }

        if (table === chapters) {
          return {
            where: () => ({
              limit: async () => {
                const row = this.chapterRows.get(this.lastChapterKey);
                return row ? [row] : [];
              },
            }),
          };
        }

        if (table === seriesSources) {
          return {
            where: () => ({
              for: async () =>
                this.sourceExists
                  ? [{ lastSyncedAt: this.sourceRow.lastSyncedAt }]
                  : [],
            }),
          };
        }

        if (table === outboxEvents) {
          return {
            where: () => ({
              limit: async () => {
                const row = this.outboxRows.get(this.lastOutboxKey);
                return row ? [{ id: row.id }] : [];
              },
            }),
          };
        }

        throw new Error("unknown selected table");
      },
    }),
    transaction: <T>(callback: (transaction: Database) => Promise<T>) => {
      const run = async () => {
        this.transactionCount += 1;
        const snapshot = {
          chapters: new Map(this.chapterRows),
          releases: new Map(this.releaseRows),
          outbox: new Map(this.outboxRows),
          discoveries: new Map(this.discoveryRows),
          source: { ...this.sourceRow },
        };

        try {
          return await callback(this.transactionClient());
        } catch (error) {
          this.chapterRows = snapshot.chapters;
          this.releaseRows = snapshot.releases;
          this.outboxRows = snapshot.outbox;
          this.discoveryRows = snapshot.discoveries;
          Object.assign(this.sourceRow, snapshot.source);
          throw error;
        }
      };

      const result = this.lock.then(run, run);
      this.lock = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },
  } as unknown as Database;

  counts() {
    return {
      chapters: this.chapterRows.size,
      releases: this.releaseRows.size,
      events: this.outboxRows.size,
      discoveries: this.discoveryRows.size,
    };
  }

  sourceState() {
    return { ...this.sourceRow };
  }

  private chapterKey(input: typeof chapters.$inferInsert): string {
    return `${input.seriesId}:${input.numberLabel}:${input.volume ?? ""}:${input.variant ?? "main"}`;
  }

  private transactionClient(): Database {
    return {
      select: this.db.select,
      insert: (table: unknown) => ({
        values: (value: unknown) => {
          if (table === chapters) {
            const input = value as typeof chapters.$inferInsert;
            this.lastChapterKey = this.chapterKey(input);
            return {
              onConflictDoNothing: () => ({
                returning: async () => {
                  const existing = this.chapterRows.get(this.lastChapterKey);
                  if (existing) return [];

                  const now = new Date();
                  const row = {
                    ...input,
                    id: randomUUID(),
                    createdAt: now,
                    updatedAt: now,
                  } as ChapterRow;
                  this.chapterRows.set(this.lastChapterKey, row);
                  return [row];
                },
              }),
            };
          }

          if (table === releases) {
            const input = value as typeof releases.$inferInsert;
            return {
              onConflictDoNothing: () => ({
                returning: async () => {
                  if (input.externalId === this.failReleaseExternalId) {
                    throw new Error("simulated release insert failure");
                  }

                  const key = `${input.provider}:${input.externalId}`;
                  if (this.releaseRows.has(key)) return [];

                  const now = new Date();
                  const row = {
                    ...input,
                    id: randomUUID(),
                    createdAt: now,
                    updatedAt: now,
                  } as ReleaseRow;
                  this.releaseRows.set(key, row);
                  return [{ id: row.id }];
                },
              }),
            };
          }

          if (table === outboxEvents) {
            const input = value as typeof outboxEvents.$inferInsert;
            this.lastOutboxKey = input.idempotencyKey;
            return {
              onConflictDoNothing: () => ({
                returning: async () => {
                  if (this.outboxRows.has(this.lastOutboxKey)) return [];
                  const row = {
                    ...input,
                    id: input.id ?? randomUUID(),
                    aggregateId: input.aggregateId ?? null,
                    createdAt: new Date(),
                    dispatchedAt: null,
                    processedAt: null,
                  } as OutboxRow;
                  this.outboxRows.set(this.lastOutboxKey, row);
                  return [{ id: row.id }];
                },
              }),
            };
          }

          if (table === chapterDiscoveries) {
            const inputs = (Array.isArray(value) ? value : [value]) as Array<
              typeof chapterDiscoveries.$inferInsert
            >;
            for (const input of inputs) {
              if (this.discoveryRows.has(input.chapterId)) continue;
              this.discoveryRows.set(input.chapterId, {
                ...input,
                id: input.id ?? randomUUID(),
              } as DiscoveryRow);
            }
            return [];
          }

          throw new Error("unknown inserted table");
        },
      }),
      update: (table: unknown) => ({
        set: (values: unknown) => ({
          where: async () => {
            if (table === chapters) {
              const row = this.chapterRows.get(this.lastChapterKey);
              if (row) {
                this.chapterRows.set(this.lastChapterKey, {
                  ...row,
                  ...(values as Partial<ChapterRow>),
                });
              }
            }
            if (table === seriesSources) {
              Object.assign(this.sourceRow, values);
            }
            if (table === chapterDiscoveries) {
              const chapter = this.chapterRows.get(this.lastChapterKey);
              if (chapter) {
                const discovery = this.discoveryRows.get(chapter.id);
                if (discovery) {
                  this.discoveryRows.set(chapter.id, {
                    ...discovery,
                    ...(values as Partial<DiscoveryRow>),
                  });
                }
              }
            }
          },
        }),
      }),
    } as unknown as Database;
  }
}

function release(chapter: number): CanonicalReleaseCandidate {
  return {
    provider: "MANGA_UPDATES",
    externalId: String(500_000 + chapter),
    chapterLabel: String(chapter),
    volumeLabel: "1",
    releasedOn: "2026-08-20",
    groups: [{ name: "Group A" }],
  };
}

function syncMetadata(syncedAt = new Date()) {
  return {
    syncedAt,
    nextSyncAt: new Date(syncedAt.getTime() + 60_000),
  };
}

function resolve(max: number): ResolvedChapter[] {
  return Array.from({ length: max }, (_, index) => {
    const chapter = index + 1;
    return {
      chapter: {
        seriesId,
        number: String(chapter),
        numberLabel: String(chapter),
        volume: "1",
        variant: "main",
        title: null,
        publishedAt: new Date("2026-08-20T00:00:00.000Z"),
      },
      releases: [release(chapter)],
    };
  });
}

test("SeriesSource lookup distinguishes a missing series from a missing source", async () => {
  const database = new InMemoryChapterDatabase();
  const repository = new ChapterRepository(database.db);

  assert.deepEqual(
    await repository.findSeriesSource(seriesId, "MANGA_UPDATES"),
    { seriesId, externalId: "15180124327" },
  );

  database.sourceExists = false;
  assert.deepEqual(
    await repository.findSeriesSource(seriesId, "MANGA_UPDATES"),
    { seriesId, externalId: null },
  );

  database.seriesExists = false;
  assert.equal(
    await repository.findSeriesSource(seriesId, "MANGA_UPDATES"),
    null,
  );
});

test("chapter and release inserts are idempotent and additive", async () => {
  const database = new InMemoryChapterDatabase();
  const repository = new ChapterRepository(database.db);
  const syncedAt = new Date("2026-08-20T12:00:00.000Z");

  const first = await repository.syncResolvedChapters(
    seriesId,
    "MANGA_UPDATES",
    resolve(21),
    syncMetadata(syncedAt),
  );
  const repeated = await repository.syncResolvedChapters(
    seriesId,
    "MANGA_UPDATES",
    resolve(21),
    syncMetadata(syncedAt),
  );
  const advanced = await repository.syncResolvedChapters(
    seriesId,
    "MANGA_UPDATES",
    resolve(24),
    syncMetadata(syncedAt),
  );
  const advancedRetry = await repository.syncResolvedChapters(
    seriesId,
    "MANGA_UPDATES",
    resolve(24),
    syncMetadata(syncedAt),
  );

  assert.deepEqual(first, {
    chaptersCreated: 21,
    chaptersExisting: 0,
    createdChapterIds: first.createdChapterIds,
    discoveryEventId: null,
    releasesCreated: 21,
    releasesExisting: 0,
    syncMode: "INITIAL_BACKFILL",
  });
  assert.equal(first.createdChapterIds.length, 21);
  assert.equal(repeated.chaptersCreated, 0);
  assert.equal(repeated.releasesCreated, 0);
  assert.equal(advanced.chaptersCreated, 3);
  assert.equal(advanced.releasesCreated, 3);
  assert.equal(advanced.syncMode, "INCREMENTAL_SYNC");
  assert.equal(advanced.createdChapterIds.length, 3);
  assert.ok(advanced.discoveryEventId);
  assert.equal(advancedRetry.chaptersCreated, 0);
  assert.equal(advancedRetry.discoveryEventId, null);
  assert.deepEqual(database.counts(), {
    chapters: 24,
    releases: 24,
    events: 1,
    discoveries: 3,
  });
  assert.equal(database.sourceState().lastSyncedAt, syncedAt);
  assert.equal(database.sourceState().lastSyncStatus, "SUCCESS");
  assert.equal(database.sourceState().lastSyncError, null);
  assert.equal(database.sourceState().consecutiveSyncFailures, 0);
  assert.equal(
    database.sourceState().nextSyncAt.toISOString(),
    "2026-08-20T12:01:00.000Z",
  );
});

test("a release failure rolls the whole Chapter plus Release transaction back", async () => {
  const database = new InMemoryChapterDatabase();
  database.failReleaseExternalId = "500002";
  const repository = new ChapterRepository(database.db);

  await assert.rejects(
    repository.syncResolvedChapters(
      seriesId,
      "MANGA_UPDATES",
      resolve(3),
      syncMetadata(),
    ),
    /simulated release insert failure/,
  );
  assert.deepEqual(database.counts(), {
    chapters: 0,
    releases: 0,
    events: 0,
    discoveries: 0,
  });
});

test("concurrent syncs converge on one canonical set", async () => {
  const database = new InMemoryChapterDatabase();
  const repository = new ChapterRepository(database.db);

  const results = await Promise.all([
    repository.syncResolvedChapters(
      seriesId,
      "MANGA_UPDATES",
      resolve(22),
      syncMetadata(),
    ),
    repository.syncResolvedChapters(
      seriesId,
      "MANGA_UPDATES",
      resolve(22),
      syncMetadata(),
    ),
  ]);

  assert.deepEqual(
    results.map(({ chaptersCreated }) => chaptersCreated).sort((a, b) => a - b),
    [0, 22],
  );
  assert.deepEqual(database.counts(), {
    chapters: 22,
    releases: 22,
    events: 0,
    discoveries: 0,
  });
});

test("a new Release for an existing Chapter creates no discovery event", async () => {
  const database = new InMemoryChapterDatabase();
  const repository = new ChapterRepository(database.db);
  await repository.syncResolvedChapters(
    seriesId,
    "MANGA_UPDATES",
    resolve(1),
    syncMetadata(),
  );
  const existing = resolve(1)[0]!;
  const result = await repository.syncResolvedChapters(
    seriesId,
    "MANGA_UPDATES",
    [
      {
        ...existing,
        releases: [release(1), { ...release(1), externalId: "extra" }],
      },
    ],
    syncMetadata(),
  );

  assert.equal(result.chaptersCreated, 0);
  assert.equal(result.releasesCreated, 1);
  assert.equal(result.discoveryEventId, null);
  assert.deepEqual(database.counts(), {
    chapters: 1,
    releases: 2,
    events: 0,
    discoveries: 0,
  });
});

test("a metadata correction on an existing Chapter creates no discovery event", async () => {
  const database = new InMemoryChapterDatabase();
  const repository = new ChapterRepository(database.db);
  const [initial] = resolve(1);
  await repository.syncResolvedChapters(
    seriesId,
    "MANGA_UPDATES",
    [initial!],
    syncMetadata(),
  );
  const result = await repository.syncResolvedChapters(
    seriesId,
    "MANGA_UPDATES",
    [
      {
        ...initial!,
        chapter: {
          ...initial!.chapter,
          publishedAt: new Date("2026-08-19T00:00:00.000Z"),
        },
      },
    ],
    syncMetadata(),
  );

  assert.equal(result.chaptersCreated, 0);
  assert.equal(result.discoveryEventId, null);
  assert.deepEqual(database.counts(), {
    chapters: 1,
    releases: 1,
    events: 0,
    discoveries: 0,
  });
});
