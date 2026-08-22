import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import test from "node:test";

import { config } from "dotenv";
import { sql } from "drizzle-orm";

import { createDatabase, type Database } from "../src/client.js";
import {
  ActivityRepository,
  InvalidActivityCursorError,
} from "../src/repositories/activity.repository.js";
import { chapterDiscoveries } from "../src/schema/activity.js";
import { chapters, series } from "../src/schema/catalog.js";
import { outboxEvents } from "../src/schema/notifications.js";
import { chapterProgress, libraryEntries } from "../src/schema/user-data.js";

config({ path: resolve(process.cwd(), "../../.env"), quiet: true });

const enabled =
  process.env.RUN_DATABASE_INTEGRATION_TESTS === "true" &&
  Boolean(process.env.DATABASE_URL);

test(
  "Activity keeps canonical discovery history, scopes and cursor ordering",
  { skip: !enabled },
  async () => {
    const connection = createDatabase();
    const userA = randomUUID();
    const userB = randomUUID();
    const seriesIds = {
      followed: randomUUID(),
      dropped: randomUUID(),
      pausedOverride: randomUUID(),
      historical: randomUUID(),
    };
    const batchIds = Array.from({ length: 6 }, () => randomUUID());
    const prefix = `activity-${randomUUID().slice(0, 8)}`;
    const detectedAt = new Date("2026-08-21T12:00:00.000Z");
    const rollback = new Error("ROLLBACK_ACTIVITY_FIXTURE");

    try {
      await assert.rejects(
        connection.db.transaction(async (transaction) => {
          await transaction.execute(sql`
            insert into auth.users (id)
            values (${userA}::uuid), (${userB}::uuid)
          `);
          await transaction.insert(series).values([
            {
              id: seriesIds.followed,
              slug: `${prefix}-followed`,
              title: "Followed Manga",
              type: "MANGA",
              status: "ONGOING",
            },
            {
              id: seriesIds.dropped,
              slug: `${prefix}-dropped`,
              title: "Dropped Manhwa",
              type: "MANHWA",
              status: "ONGOING",
            },
            {
              id: seriesIds.pausedOverride,
              slug: `${prefix}-paused`,
              title: "Paused Override",
              type: "MANHUA",
              status: "HIATUS",
            },
            {
              id: seriesIds.historical,
              slug: `${prefix}-historical`,
              title: "Historical Backfill",
              type: "MANGA",
              status: "ONGOING",
            },
          ]);
          await transaction.insert(libraryEntries).values([
            {
              userId: userA,
              seriesId: seriesIds.followed,
              status: "READING",
              notifyNewChapters: false,
            },
            {
              userId: userA,
              seriesId: seriesIds.dropped,
              status: "DROPPED",
              notifyNewChapters: false,
            },
            {
              userId: userA,
              seriesId: seriesIds.pausedOverride,
              status: "PAUSED",
              notifyNewChapters: true,
            },
            {
              userId: userA,
              seriesId: seriesIds.historical,
              status: "READING",
              notifyNewChapters: true,
            },
            {
              userId: userB,
              seriesId: seriesIds.dropped,
              status: "READING",
              notifyNewChapters: true,
            },
          ]);

          const followedChapters = [10, 11, 12, 13, 14, 15, 16].map(
            (number) => ({
              id: randomUUID(),
              seriesId: seriesIds.followed,
              number: String(number),
              numberLabel: String(number),
              publishedAt:
                number === 11
                  ? null
                  : new Date(
                      number === 16
                        ? "2026-08-17T00:00:00.000Z"
                        : number === 12 || number === 13 || number === 14
                          ? "2026-08-20T00:00:00.000Z"
                          : "2026-08-18T00:00:00.000Z",
                    ),
            }),
          );
          const droppedChapter = {
            id: randomUUID(),
            seriesId: seriesIds.dropped,
            number: "1",
            numberLabel: "1",
            publishedAt: null,
          };
          const pausedChapter = {
            id: randomUUID(),
            seriesId: seriesIds.pausedOverride,
            number: "1",
            numberLabel: "1",
            publishedAt: null,
          };
          await transaction
            .insert(chapters)
            .values([...followedChapters, droppedChapter, pausedChapter]);
          await transaction.execute(sql`
            insert into chapters (series_id, number, number_label, variant)
            select
              ${seriesIds.historical}::uuid,
              generated::numeric,
              generated::text,
              'main'
            from generate_series(1, 500) generated
          `);

          await transaction.insert(outboxEvents).values(
            batchIds.map((id, index) => ({
              id,
              aggregateId:
                index === 3
                  ? seriesIds.dropped
                  : index === 4
                    ? seriesIds.pausedOverride
                    : seriesIds.followed,
              idempotencyKey: `activity-fixture-${id}`,
              payload: { chapterIds: [] },
              type: "CHAPTERS_DISCOVERED" as const,
              createdAt: new Date(detectedAt.getTime() - index * 60_000),
            })),
          );

          const activityRows = [
            {
              chapter: followedChapters[0]!,
              batchId: batchIds[0]!,
              activityAt: new Date("2026-08-18T00:00:00.000Z"),
              dateSource: "PUBLISHED" as const,
            },
            {
              chapter: followedChapters[1]!,
              batchId: batchIds[1]!,
              activityAt: detectedAt,
              dateSource: "DISCOVERED" as const,
            },
            ...followedChapters.slice(2, 5).map((chapter) => ({
              chapter,
              batchId: batchIds[2]!,
              activityAt: new Date("2026-08-20T00:00:00.000Z"),
              dateSource: "PUBLISHED" as const,
            })),
            {
              chapter: droppedChapter,
              batchId: batchIds[3]!,
              activityAt: detectedAt,
              dateSource: "DISCOVERED" as const,
            },
            {
              chapter: pausedChapter,
              batchId: batchIds[4]!,
              activityAt: new Date(detectedAt.getTime() - 60_000),
              dateSource: "DISCOVERED" as const,
            },
            ...followedChapters.slice(5).map((chapter) => ({
              chapter,
              batchId: batchIds[5]!,
              activityAt: chapter.publishedAt!,
              dateSource: "PUBLISHED" as const,
            })),
          ];
          await transaction.insert(chapterDiscoveries).values(
            activityRows.map(({ chapter, ...activity }) => ({
              ...activity,
              chapterId: chapter.id,
              seriesId: chapter.seriesId,
              discoveredAt: detectedAt,
            })),
          );
          await transaction.insert(chapterProgress).values([
            {
              userId: userA,
              chapterId: followedChapters[0]!.id,
              readAt: detectedAt,
            },
            {
              userId: userB,
              chapterId: followedChapters[1]!.id,
              readAt: detectedAt,
            },
          ]);

          const repository = new ActivityRepository(
            transaction as unknown as Database,
          );
          const followingA = await repository.list({
            scope: "FOLLOWING",
            type: null,
            cursor: null,
            limit: 50,
            userId: userA,
          });
          assert.ok(
            followingA.items.every(
              ({ series: itemSeries }) =>
                itemSeries.id !== seriesIds.dropped &&
                itemSeries.id !== seriesIds.historical,
            ),
          );
          assert.ok(
            followingA.items.some(
              ({ series: itemSeries }) =>
                itemSeries.id === seriesIds.pausedOverride,
            ),
          );
          const published = followingA.items.find(({ chapters: values }) =>
            values.some(({ numberLabel }) => numberLabel === "10"),
          );
          assert.equal(published?.dateSource, "PUBLISHED");
          assert.equal(
            published?.activityAt.toISOString(),
            "2026-08-18T00:00:00.000Z",
          );
          assert.equal(published?.allRead, true);
          const fallback = followingA.items.find(({ chapters: values }) =>
            values.some(({ numberLabel }) => numberLabel === "11"),
          );
          assert.equal(fallback?.dateSource, "DISCOVERED");
          assert.equal(
            fallback?.activityAt.toISOString(),
            detectedAt.toISOString(),
          );
          assert.equal(fallback?.allRead, false);
          assert.deepEqual(
            followingA.items
              .find(({ chapters: values }) =>
                values.some(({ numberLabel }) => numberLabel === "12"),
              )
              ?.chapters.map(({ numberLabel }) => numberLabel),
            ["12", "13", "14"],
          );
          assert.ok(
            followingA.items.some(
              ({ chapters: values }) =>
                values.length === 1 && values[0]?.numberLabel === "15",
            ),
          );
          assert.ok(
            followingA.items.some(
              ({ chapters: values }) =>
                values.length === 1 && values[0]?.numberLabel === "16",
            ),
          );

          const all = await repository.list({
            scope: "ALL",
            type: null,
            cursor: null,
            limit: 50,
            userId: userA,
          });
          assert.ok(
            all.items.some(
              ({ series: itemSeries }) => itemSeries.id === seriesIds.dropped,
            ),
          );
          assert.ok(all.items.every(({ allRead }) => allRead === null));

          const userBFollowing = await repository.list({
            scope: "FOLLOWING",
            type: null,
            cursor: null,
            limit: 50,
            userId: userB,
          });
          assert.deepEqual(
            [...new Set(userBFollowing.items.map((item) => item.series.id))],
            [seriesIds.dropped],
          );

          for (const type of ["MANGA", "MANHWA", "MANHUA"] as const) {
            const filtered = await repository.list({
              scope: "ALL",
              type,
              cursor: null,
              limit: 50,
              userId: userA,
            });
            assert.ok(
              filtered.items.length > 0 &&
                filtered.items.every(
                  ({ series: itemSeries }) => itemSeries.type === type,
                ),
            );
          }

          const pagedIds: string[] = [];
          let cursor: string | null = null;
          do {
            const page = await repository.list({
              scope: "ALL",
              type: null,
              cursor,
              limit: 2,
              userId: userA,
            });
            pagedIds.push(...page.items.map(({ id }) => id));
            cursor = page.nextCursor;
          } while (cursor);
          assert.equal(new Set(pagedIds).size, all.items.length);
          assert.deepEqual(
            new Set(pagedIds),
            new Set(all.items.map(({ id }) => id)),
          );

          await assert.rejects(
            repository.list({
              scope: "ALL",
              type: null,
              cursor: "invalid",
              limit: 20,
              userId: userA,
            }),
            InvalidActivityCursorError,
          );
          throw rollback;
        }),
        (error) => error === rollback,
      );
    } finally {
      await connection.close();
    }
  },
);
