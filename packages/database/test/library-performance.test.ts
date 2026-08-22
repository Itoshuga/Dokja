import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import test from "node:test";

import { config } from "dotenv";
import { and, eq, sql } from "drizzle-orm";

import { createDatabase, type Database } from "../src/client.js";
import { NotificationRepository } from "../src/repositories/notification.repository.js";
import { HomeRepository } from "../src/repositories/home.repository.js";
import { TrackingRepository } from "../src/repositories/tracking.repository.js";
import { chapters, series } from "../src/schema/catalog.js";
import { notifications, outboxEvents } from "../src/schema/notifications.js";
import {
  notificationDeliveries,
  pushSubscriptions,
} from "../src/schema/push.js";
import { libraryEntries } from "../src/schema/user-data.js";

config({ path: resolve(process.cwd(), "../../.env"), quiet: true });

const enabled =
  process.env.RUN_DATABASE_INTEGRATION_TESTS === "true" &&
  Boolean(process.env.DATABASE_URL);

test(
  "a 500-entry library stays paginated and is loaded without N+1",
  { skip: !enabled },
  async () => {
    const connection = createDatabase();
    const userId = randomUUID();
    const prefix = `perf-${randomUUID().slice(0, 8)}`;
    const rollback = new Error("ROLLBACK_LIBRARY_PERFORMANCE_FIXTURE");
    let elapsedMs = 0;
    let result:
      Awaited<ReturnType<TrackingRepository["listLibrary"]>> | undefined;
    let home: Awaited<ReturnType<HomeRepository["getDashboard"]>> | undefined;

    try {
      await assert.rejects(
        connection.db.transaction(async (transaction) => {
          await transaction.execute(
            sql`insert into auth.users (id) values (${userId}::uuid)`,
          );
          await transaction.execute(sql`
            insert into ${series} (id, slug, title, type, status)
            select
              gen_random_uuid(),
              ${prefix} || '-' || generated::text,
              'Performance Series ' || lpad(generated::text, 3, '0'),
              'MANGA'::series_type,
              'ONGOING'::series_status
            from generate_series(1, 500) generated
          `);
          await transaction.execute(sql`
            insert into library_entries
              (user_id, series_id, status, notify_new_chapters)
            select
              ${userId}::uuid,
              id,
              case row_number() over (order by slug) % 5
                when 0 then 'READING'::library_status
                when 1 then 'PLANNED'::library_status
                when 2 then 'PAUSED'::library_status
                when 3 then 'COMPLETED'::library_status
                else 'DROPPED'::library_status
              end,
              row_number() over (order by slug) % 5 = 0
            from ${series}
            where slug like ${`${prefix}%`}
          `);
          await transaction.execute(sql`
            insert into chapters
              (series_id, number, number_label, variant)
            select
              id,
              chapter_number::numeric,
              chapter_number::text,
              'main'
            from ${series}
            cross join generate_series(1, 3) chapter_number
            where slug like ${`${prefix}%`}
          `);
          await transaction.execute(sql`
            insert into chapter_progress (user_id, chapter_id)
            select ${userId}::uuid, chapter_id
            from (
              select
                chapters.id as chapter_id,
                row_number() over (
                  partition by chapters.series_id
                  order by chapters.number
                ) as position
              from chapters
              inner join ${series} on ${series.id} = chapters.series_id
              where ${series.slug} like ${`${prefix}%`}
            ) ordered
            where position = 1
          `);

          const repository = new TrackingRepository(
            transaction as unknown as Database,
          );
          const startedAt = performance.now();
          result = await repository.listLibrary(userId, {
            status: null,
            query: "",
            sort: "RECENTLY_READ",
            page: 1,
            perPage: 24,
          });
          home = await new HomeRepository(
            transaction as unknown as Database,
          ).getDashboard(userId);
          elapsedMs = performance.now() - startedAt;
          throw rollback;
        }),
        (error) => error === rollback,
      );

      assert.ok(result);
      assert.equal(result.counts.ALL, 500);
      assert.equal(result.items.length, 24);
      assert.equal(result.pagination.totalPages, 21);
      assert.equal(result.continueReading.length, 4);
      assert.ok(home);
      assert.equal(home.libraryCount, 500);
      assert.equal(home.continueReading.length, 5);
      assert.equal(home.planned.length, 4);
      assert.ok(home.newChapters.length <= 5);
      assert.ok(home.upToDate.length <= 8);
      assert.ok(home.recentlyRead.length <= 5);
      assert.ok(elapsedMs < 2_000, `Library query took ${elapsedMs} ms`);

      const clean = await connection.db
        .select({ id: series.id })
        .from(series)
        .where(sql`${series.slug} like ${`${prefix}%`}`);
      assert.equal(clean.length, 0);
    } finally {
      await connection.close();
    }
  },
);

test(
  "notification fan-out follows status defaults and an explicit Paused override",
  { skip: !enabled },
  async () => {
    const connection = createDatabase();
    const readingUserId = randomUUID();
    const plannedUserId = randomUUID();
    const pausedUserId = randomUUID();
    const droppedUserId = randomUUID();
    const seriesId = randomUUID();
    const chapterId = randomUUID();
    const eventId = randomUUID();
    const readingDesktopSubscriptionId = randomUUID();
    const readingPhoneSubscriptionId = randomUUID();
    const readingLateSubscriptionId = randomUUID();
    const slug = `notifications-${randomUUID().slice(0, 8)}`;
    const rollback = new Error("ROLLBACK_LIBRARY_NOTIFICATION_FIXTURE");

    try {
      await assert.rejects(
        connection.db.transaction(async (transaction) => {
          await transaction.execute(sql`
            insert into auth.users (id)
            values
              (${readingUserId}::uuid),
              (${plannedUserId}::uuid),
              (${pausedUserId}::uuid),
              (${droppedUserId}::uuid)
          `);
          await transaction.insert(series).values({
            id: seriesId,
            slug,
            title: "Notification Matrix",
            type: "MANGA",
            status: "ONGOING",
          });
          await transaction.insert(chapters).values({
            id: chapterId,
            seriesId,
            number: "1",
            numberLabel: "1",
          });
          const eventCreatedAt = new Date(Date.now() + 60_000);
          const entryCreatedAt = new Date(eventCreatedAt.getTime() - 30_000);
          await transaction.insert(libraryEntries).values([
            {
              createdAt: entryCreatedAt,
              userId: readingUserId,
              seriesId,
              status: "READING",
              notifyNewChapters: true,
            },
            {
              createdAt: entryCreatedAt,
              userId: plannedUserId,
              seriesId,
              status: "PLANNED",
              notifyNewChapters: false,
            },
            {
              createdAt: entryCreatedAt,
              userId: pausedUserId,
              seriesId,
              status: "PAUSED",
              notifyNewChapters: true,
            },
            {
              createdAt: entryCreatedAt,
              userId: droppedUserId,
              seriesId,
              status: "DROPPED",
              notifyNewChapters: false,
            },
          ]);
          await transaction.insert(pushSubscriptions).values([
            {
              id: readingDesktopSubscriptionId,
              userId: readingUserId,
              endpoint: `https://push.example.test/${readingDesktopSubscriptionId}`,
              auth: "abcdefghijklmnopqrstuv",
              p256dh:
                "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
              createdAt: new Date(eventCreatedAt.getTime() - 1_000),
            },
            {
              id: readingPhoneSubscriptionId,
              userId: readingUserId,
              endpoint: `https://push.example.test/${readingPhoneSubscriptionId}`,
              auth: "abcdefghijklmnopqrstuv",
              p256dh:
                "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
              createdAt: new Date(eventCreatedAt.getTime() - 1_000),
            },
            {
              userId: pausedUserId,
              endpoint: `https://push.example.test/${pausedUserId}`,
              auth: "abcdefghijklmnopqrstuv",
              p256dh:
                "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
              createdAt: new Date(eventCreatedAt.getTime() - 1_000),
            },
            {
              id: readingLateSubscriptionId,
              userId: readingUserId,
              endpoint: `https://push.example.test/${readingLateSubscriptionId}`,
              auth: "abcdefghijklmnopqrstuv",
              p256dh:
                "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
              createdAt: new Date(eventCreatedAt.getTime() + 1_000),
            },
            {
              userId: plannedUserId,
              endpoint: `https://push.example.test/${plannedUserId}`,
              auth: "abcdefghijklmnopqrstuv",
              p256dh:
                "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
              createdAt: new Date(eventCreatedAt.getTime() - 1_000),
            },
          ]);
          await transaction.insert(outboxEvents).values({
            id: eventId,
            type: "CHAPTERS_DISCOVERED",
            aggregateId: seriesId,
            idempotencyKey: `integration-${eventId}`,
            payload: {
              seriesId,
              chapterIds: [chapterId],
              syncMode: "INCREMENTAL_SYNC",
            },
            createdAt: eventCreatedAt,
          });

          const repository = new NotificationRepository(
            transaction as unknown as Database,
          );
          const event = await repository.loadNewChapterEvent(eventId);
          assert.ok(event);
          const fanOut = await repository.createNewChapterNotificationBatch(
            event,
            null,
            500,
          );
          assert.equal(fanOut.eligible, 2);
          assert.equal(fanOut.created, 2);
          assert.equal(fanOut.deliveriesCreated, 3);
          const recipients = await transaction
            .select({ userId: notifications.userId })
            .from(notifications)
            .where(eq(notifications.eventId, eventId));
          assert.deepEqual(
            recipients.map((row) => row.userId).sort(),
            [pausedUserId, readingUserId].sort(),
          );
          const deliveries = await transaction
            .select({ subscriptionId: notificationDeliveries.subscriptionId })
            .from(notificationDeliveries);
          assert.equal(deliveries.length, 3);
          assert.ok(
            deliveries.some(
              ({ subscriptionId }) =>
                subscriptionId === readingDesktopSubscriptionId,
            ),
          );
          assert.ok(
            deliveries.some(
              ({ subscriptionId }) =>
                subscriptionId === readingPhoneSubscriptionId,
            ),
          );
          assert.ok(
            deliveries.every(
              ({ subscriptionId }) =>
                subscriptionId !== readingLateSubscriptionId,
            ),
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

test(
  "Planned → first read → Reading → Continue Reading → Pause works in PostgreSQL",
  { skip: !enabled },
  async () => {
    const connection = createDatabase();
    const userId = randomUUID();
    const otherUserId = randomUUID();
    const seriesId = randomUUID();
    const firstChapterId = randomUUID();
    const secondChapterId = randomUUID();
    const thirdChapterId = randomUUID();
    const slug = `workflow-${randomUUID().slice(0, 8)}`;
    const rollback = new Error("ROLLBACK_LIBRARY_WORKFLOW_FIXTURE");

    try {
      await assert.rejects(
        connection.db.transaction(async (transaction) => {
          await transaction.execute(sql`
            insert into auth.users (id)
            values (${userId}::uuid), (${otherUserId}::uuid)
          `);
          await transaction.insert(series).values({
            id: seriesId,
            slug,
            title: "Library Workflow",
            type: "MANGA",
            status: "ONGOING",
          });
          await transaction.insert(chapters).values([
            {
              id: firstChapterId,
              seriesId,
              number: "1",
              numberLabel: "1",
            },
            {
              id: secondChapterId,
              seriesId,
              number: "2",
              numberLabel: "2",
            },
          ]);
          const repository = new TrackingRepository(
            transaction as unknown as Database,
          );

          const added = await repository.addToLibrary(userId, seriesId);
          assert.equal(added?.status, "PLANNED");
          assert.equal(added?.notifyNewChapters, false);
          const [beforeIdempotent] = await transaction
            .select({ updatedAt: libraryEntries.updatedAt })
            .from(libraryEntries)
            .where(
              and(
                eq(libraryEntries.userId, userId),
                eq(libraryEntries.seriesId, seriesId),
              ),
            );
          await repository.updateLibraryStatus(userId, seriesId, "PLANNED");
          const [afterIdempotent] = await transaction
            .select({ updatedAt: libraryEntries.updatedAt })
            .from(libraryEntries)
            .where(
              and(
                eq(libraryEntries.userId, userId),
                eq(libraryEntries.seriesId, seriesId),
              ),
            );
          assert.equal(
            afterIdempotent?.updatedAt.getTime(),
            beforeIdempotent?.updatedAt.getTime(),
          );
          assert.equal(
            await repository.updateLibraryStatus(
              otherUserId,
              seriesId,
              "DROPPED",
            ),
            null,
          );

          const firstRead = await repository.setChapterRead(
            userId,
            firstChapterId,
            true,
          );
          assert.equal(firstRead?.status, "READING");
          const reading = await repository.listLibrary(userId, {
            status: "READING",
            query: "",
            sort: "RECENTLY_READ",
            page: 1,
            perPage: 24,
          });
          assert.equal(
            reading.continueReading[0]?.progress.nextChapter?.id,
            secondChapterId,
          );

          await repository.updateLibraryStatus(userId, seriesId, "PAUSED");
          const paused = await repository.listLibrary(userId, {
            status: "PAUSED",
            query: "",
            sort: "RECENTLY_READ",
            page: 1,
            perPage: 24,
          });
          assert.equal(paused.items[0]?.progress.read, 1);
          assert.equal(paused.continueReading.length, 0);
          const pausedRead = await repository.setChapterRead(
            userId,
            secondChapterId,
            true,
          );
          assert.equal(pausedRead?.status, "PAUSED");

          await repository.updateLibraryStatus(userId, seriesId, "READING");
          const upToDate = await repository.listLibrary(userId, {
            status: "READING",
            query: "",
            sort: "RECENTLY_READ",
            page: 1,
            perPage: 24,
          });
          assert.equal(upToDate.items[0]?.isUpToDate, true);
          assert.equal(upToDate.continueReading.length, 0);
          await transaction.insert(chapters).values({
            id: thirdChapterId,
            seriesId,
            number: "3",
            numberLabel: "3",
          });
          const newChapter = await repository.listLibrary(userId, {
            status: "READING",
            query: "",
            sort: "RECENTLY_UPDATED",
            page: 1,
            perPage: 24,
          });
          assert.equal(
            newChapter.continueReading[0]?.progress.nextChapter?.id,
            thirdChapterId,
          );
          throw rollback;
        }),
        (error) => error === rollback,
      );

      const clean = await connection.db
        .select({ id: series.id })
        .from(series)
        .where(eq(series.id, seriesId));
      assert.equal(clean.length, 0);
    } finally {
      await connection.close();
    }
  },
);
