import assert from "node:assert/strict";
import test from "node:test";

import {
  CreateNewChapterNotificationsService,
  type NewChapterNotificationEvent,
  type NotificationFanOutPersistence,
} from "../src/index.js";

const eventId = "00000000-0000-4000-8000-000000000099";

class MemoryNotificationPersistence implements NotificationFanOutPersistence {
  readonly notifications = new Set<string>();
  readonly event: NewChapterNotificationEvent = {
    id: eventId,
    seriesId: "00000000-0000-4000-8000-000000000001",
    seriesSlug: "solo-leveling",
    seriesTitle: "Solo Leveling",
    createdAt: new Date("2026-08-21T12:00:00.000Z"),
    chapters: [
      { id: "00000000-0000-4000-8000-000000000101", numberLabel: "101" },
      { id: "00000000-0000-4000-8000-000000000102", numberLabel: "102" },
      { id: "00000000-0000-4000-8000-000000000103", numberLabel: "103" },
    ],
    processedAt: null,
  };
  readonly entries = [
    { id: "1", userId: "user-reading", eligible: true },
    { id: "2", userId: "user-planned-default", eligible: false },
    { id: "3", userId: "user-paused-override", eligible: true },
    { id: "4", userId: "user-dropped", eligible: false },
    { id: "5", userId: "user-disabled", eligible: false },
    { id: "6", userId: "user-added-after-event", eligible: false },
  ];
  processedAt: Date | null = null;
  failAfterFirstBatch = false;
  private batchCalls = 0;

  loadNewChapterEvent() {
    return Promise.resolve({ ...this.event, processedAt: this.processedAt });
  }

  createNewChapterNotificationBatch(
    _event: NewChapterNotificationEvent,
    afterEntryId: string | null,
    batchSize: number,
  ) {
    this.batchCalls += 1;
    if (this.failAfterFirstBatch && this.batchCalls === 2) {
      return Promise.reject(new Error("simulated second batch failure"));
    }
    const rows = this.entries
      .filter(
        (entry) => entry.eligible && (!afterEntryId || entry.id > afterEntryId),
      )
      .slice(0, batchSize);
    let created = 0;
    for (const row of rows) {
      const key = `${row.userId}:${eventId}`;
      if (!this.notifications.has(key)) {
        this.notifications.add(key);
        created += 1;
      }
    }
    return Promise.resolve({
      created,
      deliveriesCreated: 0,
      eligible: rows.length,
      nextCursor: rows.length === batchSize ? rows.at(-1)!.id : null,
    });
  }

  markEventProcessed(_eventId: string, processedAt: Date) {
    this.processedAt = processedAt;
    return Promise.resolve();
  }
}

test("fan-out groups three chapters and only targets eligible followers", async () => {
  const persistence = new MemoryNotificationPersistence();
  const service = new CreateNewChapterNotificationsService(persistence, 1, {
    now: () => new Date("2026-08-21T12:01:00.000Z"),
  });

  const result = await service.execute(eventId);

  assert.equal(persistence.event.chapters.length, 3);
  assert.deepEqual([...persistence.notifications].sort(), [
    `user-paused-override:${eventId}`,
    `user-reading:${eventId}`,
  ]);
  assert.equal(result.notificationsCreated, 2);
  assert.equal(result.eligibleUsers, 2);
  assert.ok(persistence.processedAt);
});

test("a retry after a partial batch failure never duplicates a user notification", async () => {
  const persistence = new MemoryNotificationPersistence();
  persistence.failAfterFirstBatch = true;
  const service = new CreateNewChapterNotificationsService(persistence, 1);

  await assert.rejects(service.execute(eventId), /second batch failure/);
  assert.equal(persistence.notifications.size, 1);
  persistence.failAfterFirstBatch = false;
  const result = await service.execute(eventId);

  assert.equal(persistence.notifications.size, 2);
  assert.equal(result.notificationsCreated, 1);
  const repeated = await service.execute(eventId);
  assert.equal(repeated.alreadyProcessed, true);
  assert.equal(persistence.notifications.size, 2);
});

test("a queued fan-out does not recreate a notification for a deleted follower", async () => {
  const persistence = new MemoryNotificationPersistence();
  const deletedIndex = persistence.entries.findIndex(
    ({ userId }) => userId === "user-reading",
  );
  persistence.entries.splice(deletedIndex, 1);

  const result = await new CreateNewChapterNotificationsService(
    persistence,
    10,
  ).execute(eventId);

  assert.equal(result.eligibleUsers, 1);
  assert.equal(persistence.notifications.has(`user-reading:${eventId}`), false);
  assert.equal(
    persistence.notifications.has(`user-paused-override:${eventId}`),
    true,
  );
});
