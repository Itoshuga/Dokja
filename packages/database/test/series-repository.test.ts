import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import type { CanonicalSeriesImport } from "@dokja/domain";

import type { Database } from "../src/client.js";
import { SeriesRepository } from "../src/repositories/series.repository.js";
import { pageContainingChapter } from "../src/repositories/tracking.repository.js";
import { series, seriesSources, seriesTitles } from "../src/schema/catalog.js";

type SeriesRow = typeof series.$inferSelect;
type SourceRow = typeof seriesSources.$inferSelect;
type TitleRow = typeof seriesTitles.$inferSelect;

class InMemoryTransactionalDatabase {
  private seriesRows = new Map<string, SeriesRow>();
  private sourceRows = new Map<string, SourceRow>();
  private titleRows: TitleRow[] = [];
  private lock: Promise<void> = Promise.resolve();

  failTitleInsert = false;
  transactionCount = 0;

  readonly db = {
    select: () => {
      const result = this.firstJoinedRow();
      return {
        from: () => ({
          innerJoin: () => ({
            where: () => ({
              limit: async () => (result ? [result] : []),
            }),
          }),
        }),
      };
    },
    transaction: <T>(callback: (transaction: Database) => Promise<T>) => {
      const run = async () => {
        this.transactionCount += 1;
        const snapshot = {
          seriesRows: new Map(this.seriesRows),
          sourceRows: new Map(this.sourceRows),
          titleRows: [...this.titleRows],
        };

        try {
          return await callback(this.transactionClient());
        } catch (error) {
          this.seriesRows = snapshot.seriesRows;
          this.sourceRows = snapshot.sourceRows;
          this.titleRows = snapshot.titleRows;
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
      series: this.seriesRows.size,
      sources: this.sourceRows.size,
      titles: this.titleRows.length,
    };
  }

  private firstJoinedRow() {
    const source = this.sourceRows.values().next().value as
      SourceRow | undefined;
    if (!source) return null;

    const canonicalSeries = this.seriesRows.get(source.seriesId);
    return canonicalSeries ? { series: canonicalSeries, source } : null;
  }

  private transactionClient(): Database {
    return {
      insert: (table: unknown) => ({
        values: (values: unknown) => {
          if (table === series) {
            return {
              returning: async () => {
                const input = values as typeof series.$inferInsert;
                const now = new Date();
                const row = {
                  ...input,
                  id: randomUUID(),
                  createdAt: now,
                  updatedAt: now,
                } as SeriesRow;
                this.seriesRows.set(row.id, row);
                return [row];
              },
            };
          }

          if (table === seriesSources) {
            const input = values as typeof seriesSources.$inferInsert;
            return {
              onConflictDoNothing: () => ({
                returning: async () => {
                  const key = `${input.provider}:${input.externalId}`;
                  if (this.sourceRows.has(key)) return [];

                  const now = new Date();
                  const row = {
                    ...input,
                    id: randomUUID(),
                    createdAt: now,
                    updatedAt: now,
                  } as SourceRow;
                  this.sourceRows.set(key, row);
                  return [row];
                },
              }),
            };
          }

          if (table === seriesTitles) {
            return Promise.resolve().then(() => {
              if (this.failTitleInsert) {
                throw new Error("simulated title insert failure");
              }

              const inputs = values as (typeof seriesTitles.$inferInsert)[];
              for (const input of inputs) {
                this.titleRows.push({
                  ...input,
                  id: randomUUID(),
                  createdAt: new Date(),
                } as TitleRow);
              }
            });
          }

          throw new Error("unknown table");
        },
      }),
    } as unknown as Database;
  }
}

const canonicalImport: CanonicalSeriesImport = {
  series: {
    slug: "solo-leveling-mu-11398765432",
    title: "Solo Leveling",
    description: "A hunter receives a mysterious power.",
    type: "MANHWA",
    status: "COMPLETED",
    originalLanguage: "ko",
    publicationYear: 2018,
    coverUrl: "https://cdn.mangaupdates.com/image/solo-leveling.jpg",
    alternativeTitles: [
      {
        language: "und",
        title: "Na Honjaman Level Up",
        type: "ALTERNATIVE",
      },
    ],
  },
  source: {
    provider: "MANGA_UPDATES",
    externalId: "11398765432",
    externalUrl:
      "https://www.mangaupdates.com/series/11398765432/solo-leveling",
    rawData: { series_id: 11398765432 },
    lastSyncedAt: new Date("2026-08-20T00:00:00.000Z"),
  },
};

test("the first import commits Series, SeriesSource and alternate titles", async () => {
  const database = new InMemoryTransactionalDatabase();
  const repository = new SeriesRepository(database.db);

  const result = await repository.importCanonicalSeries(canonicalImport);

  assert.equal(result.created, true);
  assert.equal(result.source.externalId, "11398765432");
  assert.deepEqual(database.counts(), { series: 1, sources: 1, titles: 1 });
  assert.equal(database.transactionCount, 1);
});

test("a repeated import returns the existing canonical series", async () => {
  const database = new InMemoryTransactionalDatabase();
  const repository = new SeriesRepository(database.db);

  const first = await repository.importCanonicalSeries(canonicalImport);
  const second = await repository.importCanonicalSeries(canonicalImport);

  assert.equal(second.created, false);
  assert.equal(second.series.id, first.series.id);
  assert.deepEqual(database.counts(), { series: 1, sources: 1, titles: 1 });
  assert.equal(database.transactionCount, 1);
});

test("concurrent imports converge on one source and roll back the loser", async () => {
  const database = new InMemoryTransactionalDatabase();
  const repository = new SeriesRepository(database.db);

  const results = await Promise.all([
    repository.importCanonicalSeries(canonicalImport),
    repository.importCanonicalSeries(canonicalImport),
  ]);

  assert.deepEqual(results.map((result) => result.created).sort(), [
    false,
    true,
  ]);
  assert.equal(results[0]?.series.id, results[1]?.series.id);
  assert.deepEqual(database.counts(), { series: 1, sources: 1, titles: 1 });
  assert.equal(database.transactionCount, 2);
});

test("a child insert failure rolls back the complete import transaction", async () => {
  const database = new InMemoryTransactionalDatabase();
  database.failTitleInsert = true;
  const repository = new SeriesRepository(database.db);

  await assert.rejects(
    repository.importCanonicalSeries(canonicalImport),
    /simulated title insert failure/,
  );
  assert.deepEqual(database.counts(), { series: 0, sources: 0, titles: 0 });
});

test("landing covers stay bounded and expose only presentation fields", async () => {
  const rows = [
    {
      id: randomUUID(),
      slug: "solo-leveling",
      title: "Solo Leveling",
      coverUrl: "https://cdn.mangaupdates.com/image/solo.jpg",
    },
  ];
  const database = {
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: async (limit: number) => rows.slice(0, limit),
          }),
        }),
      }),
    }),
  } as unknown as Database;

  const result = await new SeriesRepository(database).listLandingCovers(38);

  assert.deepEqual(result, rows);
  assert.deepEqual(Object.keys(result[0] ?? {}).sort(), [
    "coverUrl",
    "id",
    "slug",
    "title",
  ]);
});

test("a requested chapter opens its canonical page in a 1000 chapter series", () => {
  const ids = Array.from(
    { length: 1000 },
    (_, index) => `chapter-${index + 1}`,
  );

  assert.equal(pageContainingChapter(ids, "chapter-1", 50, 1), 1);
  assert.equal(pageContainingChapter(ids, "chapter-501", 50, 1), 11);
  assert.equal(pageContainingChapter(ids, "chapter-1000", 50, 1), 20);
  assert.equal(pageContainingChapter(ids, "missing", 50, 3), 3);
});
