import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import test from "node:test";

import { config } from "dotenv";
import { count, eq, inArray, sql } from "drizzle-orm";

import { createDatabase } from "../src/client.js";
import { chapterDiscoveries } from "../src/schema/activity.js";
import { chapters, releases, series } from "../src/schema/catalog.js";
import {
  notificationChapters,
  notifications,
  outboxEvents,
} from "../src/schema/notifications.js";
import {
  notificationDeliveries,
  pushSubscriptions,
} from "../src/schema/push.js";
import {
  chapterProgress,
  libraryEntries,
  readingActivityEvents,
  userProfiles,
} from "../src/schema/user-data.js";

config({ path: resolve(process.cwd(), "../../.env"), quiet: true });

const enabled =
  process.env.RUN_DATABASE_INTEGRATION_TESTS === "true" &&
  Boolean(process.env.DATABASE_URL);

test(
  "hard-deleting auth User A removes every personal row and preserves User B and the shared catalog",
  { skip: !enabled },
  async () => {
    const connection = createDatabase();
    const userA = randomUUID();
    const userB = randomUUID();
    const seriesId = randomUUID();
    const chapterId = randomUUID();
    const releaseId = randomUUID();
    const eventId = randomUUID();
    const discoveryId = randomUUID();
    const notificationA = randomUUID();
    const notificationB = randomUUID();
    const subscriptionA = randomUUID();
    const subscriptionB = randomUUID();
    const deliveryA = randomUUID();
    const deliveryB = randomUUID();
    const rollback = new Error("ROLLBACK_ACCOUNT_DELETION_FIXTURE");
    const simulatedFailure = new Error("SIMULATED_ACCOUNT_DELETE_FAILURE");

    try {
      await assert.rejects(
        connection.db.transaction(async (transaction) => {
          await transaction.execute(sql`
            insert into auth.users (id)
            values (${userA}::uuid), (${userB}::uuid)
          `);
          await transaction
            .update(userProfiles)
            .set({ onboardingCompletedAt: new Date() })
            .where(inArray(userProfiles.userId, [userA, userB]));
          await transaction.insert(series).values({
            id: seriesId,
            slug: `account-delete-${seriesId.slice(0, 8)}`,
            title: "Shared deletion fixture",
            type: "MANHWA",
            status: "ONGOING",
          });
          await transaction.insert(chapters).values({
            id: chapterId,
            seriesId,
            number: "1",
            numberLabel: "1",
          });
          await transaction.insert(releases).values({
            id: releaseId,
            chapterId,
            provider: "MANGA_UPDATES",
            externalId: `account-delete-${releaseId}`,
          });
          await transaction.insert(outboxEvents).values({
            id: eventId,
            type: "CHAPTERS_DISCOVERED",
            aggregateId: seriesId,
            idempotencyKey: `account-delete-${eventId}`,
            payload: { chapterIds: [chapterId] },
          });
          const activityAt = new Date();
          await transaction.insert(chapterDiscoveries).values({
            id: discoveryId,
            seriesId,
            chapterId,
            batchId: eventId,
            discoveredAt: activityAt,
            activityAt,
            dateSource: "DISCOVERED",
          });
          await transaction.insert(libraryEntries).values([
            { userId: userA, seriesId, status: "READING" },
            { userId: userB, seriesId, status: "READING" },
          ]);
          await transaction.insert(chapterProgress).values([
            { userId: userA, chapterId },
            { userId: userB, chapterId },
          ]);
          await transaction.insert(readingActivityEvents).values([
            {
              userId: userA,
              seriesId,
              chapterId,
              type: "CHAPTER_PROGRESS_SET",
              chapterCount: 1,
            },
            {
              userId: userB,
              seriesId,
              chapterId,
              type: "CHAPTER_PROGRESS_SET",
              chapterCount: 1,
            },
          ]);
          await transaction.insert(notifications).values([
            {
              id: notificationA,
              userId: userA,
              eventId,
              type: "NEW_CHAPTER",
              seriesId,
              seriesSlugSnapshot: `account-delete-${seriesId.slice(0, 8)}`,
              seriesTitleSnapshot: "Shared deletion fixture",
            },
            {
              id: notificationB,
              userId: userB,
              eventId,
              type: "NEW_CHAPTER",
              seriesId,
              seriesSlugSnapshot: `account-delete-${seriesId.slice(0, 8)}`,
              seriesTitleSnapshot: "Shared deletion fixture",
            },
          ]);
          await transaction.insert(notificationChapters).values([
            {
              notificationId: notificationA,
              position: 0,
              chapterId,
              numberLabelSnapshot: "1",
            },
            {
              notificationId: notificationB,
              position: 0,
              chapterId,
              numberLabelSnapshot: "1",
            },
          ]);
          await transaction.insert(pushSubscriptions).values([
            {
              id: subscriptionA,
              userId: userA,
              endpoint: `https://push.example.test/${subscriptionA}`,
              auth: "abcdefghijklmnopqrstuv",
              p256dh:
                "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
            },
            {
              id: subscriptionB,
              userId: userB,
              endpoint: `https://push.example.test/${subscriptionB}`,
              auth: "abcdefghijklmnopqrstuv",
              p256dh:
                "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
            },
          ]);
          await transaction.insert(notificationDeliveries).values([
            {
              id: deliveryA,
              notificationId: notificationA,
              subscriptionId: subscriptionA,
            },
            {
              id: deliveryB,
              notificationId: notificationB,
              subscriptionId: subscriptionB,
            },
          ]);

          await assert.rejects(
            transaction.transaction(async (nested) => {
              await nested.execute(
                sql`delete from auth.users where id = ${userA}::uuid`,
              );
              throw simulatedFailure;
            }),
            (error) => error === simulatedFailure,
          );
          const [afterRollback] = await transaction
            .select({ value: count() })
            .from(libraryEntries)
            .where(eq(libraryEntries.userId, userA));
          assert.equal(afterRollback?.value, 1);

          await transaction.execute(
            sql`delete from auth.users where id = ${userA}::uuid`,
          );
          await transaction.execute(
            sql`delete from auth.users where id = ${userA}::uuid`,
          );

          const authA = await transaction.execute(
            sql`select id from auth.users where id = ${userA}::uuid`,
          );
          assert.equal(authA.length, 0);

          for (const [name, query] of [
            [
              "profile",
              transaction
                .select({ value: count() })
                .from(userProfiles)
                .where(eq(userProfiles.userId, userA)),
            ],
            [
              "library",
              transaction
                .select({ value: count() })
                .from(libraryEntries)
                .where(eq(libraryEntries.userId, userA)),
            ],
            [
              "progress",
              transaction
                .select({ value: count() })
                .from(chapterProgress)
                .where(eq(chapterProgress.userId, userA)),
            ],
            [
              "reading activity",
              transaction
                .select({ value: count() })
                .from(readingActivityEvents)
                .where(eq(readingActivityEvents.userId, userA)),
            ],
            [
              "notifications",
              transaction
                .select({ value: count() })
                .from(notifications)
                .where(eq(notifications.userId, userA)),
            ],
            [
              "push subscriptions",
              transaction
                .select({ value: count() })
                .from(pushSubscriptions)
                .where(eq(pushSubscriptions.userId, userA)),
            ],
            [
              "notification chapters",
              transaction
                .select({ value: count() })
                .from(notificationChapters)
                .where(eq(notificationChapters.notificationId, notificationA)),
            ],
            [
              "notification deliveries",
              transaction
                .select({ value: count() })
                .from(notificationDeliveries)
                .where(eq(notificationDeliveries.id, deliveryA)),
            ],
          ] as const) {
            const [row] = await query;
            assert.equal(row?.value, 0, `${name} still contains User A data`);
          }

          const userBCounts = await Promise.all([
            transaction
              .select({ value: count() })
              .from(userProfiles)
              .where(eq(userProfiles.userId, userB)),
            transaction
              .select({ value: count() })
              .from(libraryEntries)
              .where(eq(libraryEntries.userId, userB)),
            transaction
              .select({ value: count() })
              .from(chapterProgress)
              .where(eq(chapterProgress.userId, userB)),
            transaction
              .select({ value: count() })
              .from(readingActivityEvents)
              .where(eq(readingActivityEvents.userId, userB)),
            transaction
              .select({ value: count() })
              .from(notifications)
              .where(eq(notifications.userId, userB)),
            transaction
              .select({ value: count() })
              .from(pushSubscriptions)
              .where(eq(pushSubscriptions.userId, userB)),
            transaction
              .select({ value: count() })
              .from(notificationDeliveries)
              .where(eq(notificationDeliveries.id, deliveryB)),
          ]);
          assert.ok(
            userBCounts.every(([row]) => row?.value === 1),
            "User B personal data must stay intact",
          );

          const sharedCounts = await Promise.all([
            transaction
              .select({ value: count() })
              .from(series)
              .where(eq(series.id, seriesId)),
            transaction
              .select({ value: count() })
              .from(chapters)
              .where(eq(chapters.id, chapterId)),
            transaction
              .select({ value: count() })
              .from(releases)
              .where(eq(releases.id, releaseId)),
            transaction
              .select({ value: count() })
              .from(chapterDiscoveries)
              .where(eq(chapterDiscoveries.id, discoveryId)),
            transaction
              .select({ value: count() })
              .from(outboxEvents)
              .where(eq(outboxEvents.id, eventId)),
          ]);
          assert.ok(
            sharedCounts.every(([row]) => row?.value === 1),
            "shared catalog data must stay intact",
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
