import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import test from "node:test";

import { config } from "dotenv";
import { sql } from "drizzle-orm";

import { createDatabase, type Database } from "../src/client.js";
import { HomeRepository } from "../src/repositories/home.repository.js";
import { chapterDiscoveries } from "../src/schema/activity.js";
import { chapters, series } from "../src/schema/catalog.js";
import {
  notificationChapters,
  notifications,
  outboxEvents,
} from "../src/schema/notifications.js";
import { chapterProgress, libraryEntries } from "../src/schema/user-data.js";

config({ path: resolve(process.cwd(), "../../.env"), quiet: true });

const enabled =
  process.env.RUN_DATABASE_INTEGRATION_TESTS === "true" &&
  Boolean(process.env.DATABASE_URL);

test(
  "Home derives actionable sections from canonical progress and discoveries",
  { skip: !enabled },
  async () => {
    const connection = createDatabase();
    const userA = randomUUID();
    const userB = randomUUID();
    const ids = {
      holes: randomUUID(),
      upToDate: randomUUID(),
      completed: randomUUID(),
      recent: randomUUID(),
      planned: randomUUID(),
      discovered: randomUUID(),
      newlyBehind: randomUUID(),
      personalCompleted: randomUUID(),
      dropped: randomUUID(),
    };
    const prefix = `home-${randomUUID().slice(0, 8)}`;
    const rollback = new Error("ROLLBACK_HOME_FIXTURE");

    try {
      await assert.rejects(
        connection.db.transaction(async (transaction) => {
          await transaction.execute(sql`
            insert into auth.users (id)
            values (${userA}::uuid), (${userB}::uuid)
          `);
          await transaction.insert(series).values([
            {
              id: ids.holes,
              slug: `${prefix}-holes`,
              title: "Canonical Holes",
              type: "MANGA",
              status: "ONGOING",
            },
            {
              id: ids.upToDate,
              slug: `${prefix}-current`,
              title: "Current Series",
              type: "MANHWA",
              status: "ONGOING",
            },
            {
              id: ids.completed,
              slug: `${prefix}-completed`,
              title: "Completed Series",
              type: "MANGA",
              status: "COMPLETED",
            },
            {
              id: ids.recent,
              slug: `${prefix}-recent`,
              title: "Recent Lower Chapter",
              type: "MANHWA",
              status: "ONGOING",
            },
            {
              id: ids.planned,
              slug: `${prefix}-planned`,
              title: "Planned Series",
              type: "MANHUA",
              status: "ONGOING",
            },
            {
              id: ids.discovered,
              slug: `${prefix}-discovered`,
              title: "Discovered Series",
              type: "WEBTOON",
              status: "ONGOING",
            },
            {
              id: ids.newlyBehind,
              slug: `${prefix}-newly-behind`,
              title: "Newly Behind Series",
              type: "MANGA",
              status: "ONGOING",
            },
            {
              id: ids.personalCompleted,
              slug: `${prefix}-personally-completed`,
              title: "Personally Completed Series",
              type: "MANGA",
              status: "ONGOING",
            },
            {
              id: ids.dropped,
              slug: `${prefix}-dropped`,
              title: "Dropped Series",
              type: "MANHWA",
              status: "ONGOING",
            },
          ]);
          await transaction.insert(libraryEntries).values([
            {
              userId: userA,
              seriesId: ids.holes,
              status: "READING",
              notifyNewChapters: true,
            },
            {
              userId: userA,
              seriesId: ids.upToDate,
              status: "READING",
              notifyNewChapters: true,
            },
            {
              userId: userA,
              seriesId: ids.completed,
              status: "READING",
              notifyNewChapters: true,
            },
            {
              userId: userA,
              seriesId: ids.recent,
              status: "PAUSED",
              notifyNewChapters: false,
            },
            {
              userId: userA,
              seriesId: ids.planned,
              status: "PLANNED",
              notifyNewChapters: false,
            },
            {
              userId: userA,
              seriesId: ids.discovered,
              status: "READING",
              notifyNewChapters: true,
            },
            {
              userId: userA,
              seriesId: ids.newlyBehind,
              status: "READING",
              notifyNewChapters: true,
            },
            {
              userId: userA,
              seriesId: ids.personalCompleted,
              status: "COMPLETED",
              notifyNewChapters: false,
            },
            {
              userId: userA,
              seriesId: ids.dropped,
              status: "DROPPED",
              notifyNewChapters: false,
            },
            {
              userId: userB,
              seriesId: ids.holes,
              status: "READING",
              notifyNewChapters: true,
            },
          ]);

          const chapterRows = [
            ...[1, 2, 3, 4].map((number) => ({
              id: randomUUID(),
              seriesId: ids.holes,
              number: String(number),
              numberLabel: String(number),
            })),
            ...[1, 2].map((number) => ({
              id: randomUUID(),
              seriesId: ids.upToDate,
              number: String(number),
              numberLabel: String(number),
            })),
            ...[1, 2].map((number) => ({
              id: randomUUID(),
              seriesId: ids.completed,
              number: String(number),
              numberLabel: String(number),
            })),
            ...[10, 100].map((number) => ({
              id: randomUUID(),
              seriesId: ids.recent,
              number: String(number),
              numberLabel: String(number),
            })),
            ...[1, 2, 3, 4].map((number) => ({
              id: randomUUID(),
              seriesId: ids.discovered,
              number: String(number),
              numberLabel: String(number),
            })),
            ...[1, 2, 3, 4, 5].map((number) => ({
              id: randomUUID(),
              seriesId: ids.newlyBehind,
              number: String(number),
              numberLabel: String(number),
            })),
            {
              id: randomUUID(),
              seriesId: ids.personalCompleted,
              number: "1",
              numberLabel: "1",
            },
            {
              id: randomUUID(),
              seriesId: ids.dropped,
              number: "1",
              numberLabel: "1",
            },
          ];
          await transaction.insert(chapters).values(chapterRows);
          const forSeries = (seriesId: string) =>
            chapterRows.filter((chapter) => chapter.seriesId === seriesId);
          const now = Date.now();
          const holes = forSeries(ids.holes);
          const current = forSeries(ids.upToDate);
          const completed = forSeries(ids.completed);
          const recent = forSeries(ids.recent);
          const discovered = forSeries(ids.discovered);
          const newlyBehind = forSeries(ids.newlyBehind);
          const personallyCompleted = forSeries(ids.personalCompleted);
          await transaction.insert(chapterProgress).values([
            {
              userId: userA,
              chapterId: holes[0]!.id,
              readAt: new Date(now - 7_200_000),
            },
            {
              userId: userA,
              chapterId: holes[2]!.id,
              readAt: new Date(now - 3_600_000),
            },
            ...current.map((chapter, index) => ({
              userId: userA,
              chapterId: chapter.id,
              readAt: new Date(now - 10_000 - index),
            })),
            ...completed.map((chapter, index) => ({
              userId: userA,
              chapterId: chapter.id,
              readAt: new Date(now - 20_000 - index),
            })),
            {
              userId: userA,
              chapterId: recent.find(({ number }) => number === "100")!.id,
              readAt: new Date(now - 86_400_000),
            },
            {
              userId: userA,
              chapterId: recent.find(({ number }) => number === "10")!.id,
              readAt: new Date(now),
            },
            ...discovered.slice(0, 2).map((chapter, index) => ({
              userId: userA,
              chapterId: chapter.id,
              readAt: new Date(now - 30_000 - index),
            })),
            ...newlyBehind.map((chapter, index) => ({
              userId: userA,
              chapterId: chapter.id,
              readAt: new Date(now - 40_000 - index),
            })),
            {
              userId: userA,
              chapterId: personallyCompleted[0]!.id,
              readAt: new Date(now - 100_000),
            },
          ]);

          const eventId = randomUUID();
          const notificationId = randomUUID();
          await transaction.insert(outboxEvents).values({
            id: eventId,
            type: "CHAPTERS_DISCOVERED",
            aggregateId: ids.discovered,
            idempotencyKey: `home-discovery-${eventId}`,
            payload: { chapterIds: discovered.slice(2).map(({ id }) => id) },
          });
          await transaction.insert(notifications).values({
            id: notificationId,
            userId: userA,
            eventId,
            type: "NEW_CHAPTER",
            seriesId: ids.discovered,
            seriesSlugSnapshot: `${prefix}-discovered`,
            seriesTitleSnapshot: "Discovered Series",
          });
          await transaction.insert(notificationChapters).values(
            discovered.slice(2).map((chapter, position) => ({
              notificationId,
              position,
              chapterId: chapter.id,
              numberLabelSnapshot: chapter.numberLabel,
            })),
          );
          await transaction.insert(chapterDiscoveries).values(
            discovered.slice(2).map((chapter) => ({
              seriesId: ids.discovered,
              chapterId: chapter.id,
              batchId: eventId,
              discoveredAt: new Date(now - 1_000),
              activityAt: new Date(now - 1_000),
              dateSource: "DISCOVERED" as const,
            })),
          );

          const repository = new HomeRepository(
            transaction as unknown as Database,
          );
          const beforeChapterSix = await repository.getDashboard(userA);
          assert.ok(
            beforeChapterSix.upToDate.some(
              ({ series }) => series.id === ids.newlyBehind,
            ),
          );
          assert.ok(
            beforeChapterSix.continueReading.every(
              ({ series }) => series.id !== ids.newlyBehind,
            ),
          );

          const chapterSix = {
            id: randomUUID(),
            seriesId: ids.newlyBehind,
            number: "6",
            numberLabel: "6",
          };
          await transaction.insert(chapters).values(chapterSix);
          const chapterSixEventId = randomUUID();
          const chapterSixNotificationId = randomUUID();
          await transaction.insert(outboxEvents).values({
            id: chapterSixEventId,
            type: "CHAPTERS_DISCOVERED",
            aggregateId: ids.newlyBehind,
            idempotencyKey: `home-chapter-six-${chapterSixEventId}`,
            payload: { chapterIds: [chapterSix.id] },
          });
          await transaction.insert(notifications).values({
            id: chapterSixNotificationId,
            userId: userA,
            eventId: chapterSixEventId,
            type: "NEW_CHAPTER",
            seriesId: ids.newlyBehind,
            seriesSlugSnapshot: `${prefix}-newly-behind`,
            seriesTitleSnapshot: "Newly Behind Series",
          });
          await transaction.insert(notificationChapters).values({
            notificationId: chapterSixNotificationId,
            position: 0,
            chapterId: chapterSix.id,
            numberLabelSnapshot: "6",
          });
          await transaction.insert(chapterDiscoveries).values({
            seriesId: ids.newlyBehind,
            chapterId: chapterSix.id,
            batchId: chapterSixEventId,
            discoveredAt: new Date(now),
            activityAt: new Date(now),
            dateSource: "DISCOVERED",
          });

          const homeA = await repository.getDashboard(userA);
          assert.equal(homeA.libraryCount, 9);
          assert.equal(
            homeA.continueReading.find(({ series }) => series.id === ids.holes)
              ?.nextChapter.numberLabel,
            "2",
          );
          assert.equal(
            homeA.continueReading.find(
              ({ series }) => series.id === ids.discovered,
            )?.nextChapter.numberLabel,
            "3",
          );
          const chapterSixContinue = homeA.continueReading.find(
            ({ series }) => series.id === ids.newlyBehind,
          );
          assert.equal(chapterSixContinue?.progress.read, 5);
          assert.equal(chapterSixContinue?.progress.total, 6);
          assert.equal(chapterSixContinue?.nextChapter.numberLabel, "6");
          assert.ok(
            homeA.continueReading.every(
              ({ series }) => series.id !== ids.upToDate,
            ),
          );
          assert.ok(
            homeA.continueReading.every(
              ({ series }) =>
                ![
                  ids.recent,
                  ids.planned,
                  ids.personalCompleted,
                  ids.dropped,
                ].includes(series.id),
            ),
          );
          assert.deepEqual(
            homeA.upToDate.map(({ series }) => series.id),
            [ids.upToDate],
          );
          assert.equal(homeA.newChapters.length, 2);
          const groupedDiscovery = homeA.newChapters.find(
            ({ series }) => series.id === ids.discovered,
          );
          assert.equal(groupedDiscovery?.count, 2);
          assert.equal(groupedDiscovery?.firstChapter.numberLabel, "3");
          assert.equal(groupedDiscovery?.lastChapter.numberLabel, "4");
          const chapterSixDiscovery = homeA.newChapters.find(
            ({ series }) => series.id === ids.newlyBehind,
          );
          assert.equal(chapterSixDiscovery?.count, 1);
          assert.equal(chapterSixDiscovery?.firstChapter.numberLabel, "6");
          assert.equal(chapterSixDiscovery?.lastChapter.numberLabel, "6");
          assert.equal(
            homeA.recentlyRead.find(({ series }) => series.id === ids.recent)
              ?.lastReadChapter.numberLabel,
            "10",
          );
          assert.equal(
            homeA.recentlyRead.find(
              ({ series }) => series.id === ids.personalCompleted,
            )?.lastReadChapter.numberLabel,
            "1",
          );
          assert.equal(homeA.planned[0]?.series.id, ids.planned);

          const homeB = await repository.getDashboard(userB);
          assert.equal(homeB.libraryCount, 1);
          assert.equal(homeB.newChapters.length, 0);
          assert.equal(homeB.recentlyRead.length, 0);
          assert.equal(homeB.continueReading[0]?.nextChapter.numberLabel, "1");
          throw rollback;
        }),
        (error) => error === rollback,
      );
    } finally {
      await connection.close();
    }
  },
);
