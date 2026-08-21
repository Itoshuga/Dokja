import assert from "node:assert/strict";
import test from "node:test";

import { createOutboxDispatcherProcessor } from "../src/notifications/dispatcher.js";
import { createNewChapterNotificationProcessor } from "../src/notifications/processor.js";
import { workerEnv } from "../src/config/env.js";

const eventId = "00000000-0000-4000-8000-000000000099";

test("the dispatcher enqueues every durable pending event before marking it dispatched", async () => {
  const calls: string[] = [];
  const dispatched: string[] = [];
  const processor = createOutboxDispatcherProcessor({
    outbox: {
      listPending: () => Promise.resolve([eventId]),
      markDispatched: (id) => {
        dispatched.push(id);
        return Promise.resolve();
      },
    },
    notificationQueue: {
      enqueue: (id) => {
        calls.push(id);
        return Promise.resolve(`new-chapters-${id}`);
      },
    },
    environment: workerEnv,
    logger: { info: () => undefined, error: () => undefined },
  });

  assert.deepEqual(await processor(), { dispatched: 1 });
  assert.deepEqual(calls, [eventId]);
  assert.deepEqual(dispatched, [eventId]);
});

test("a crash during enqueue leaves the outbox event undispatched", async () => {
  let marked = false;
  const processor = createOutboxDispatcherProcessor({
    outbox: {
      listPending: () => Promise.resolve([eventId]),
      markDispatched: () => {
        marked = true;
        return Promise.resolve();
      },
    },
    notificationQueue: {
      enqueue: () => Promise.reject(new Error("redis unavailable")),
    },
    environment: workerEnv,
    logger: { info: () => undefined, error: () => undefined },
  });

  await assert.rejects(processor(), /redis unavailable/);
  assert.equal(marked, false);
});

test("the notification processor delegates only a validated event id", async () => {
  const calls: string[] = [];
  const processor = createNewChapterNotificationProcessor(
    {
      execute: (id) => {
        calls.push(id);
        return Promise.resolve({
          eventId: id,
          eligibleUsers: 2,
          notificationsCreated: 2,
          pushDeliveriesCreated: 0,
          alreadyProcessed: false,
        });
      },
    },
    { info: () => undefined, error: () => undefined },
  );

  const result = await processor({
    data: { eventId },
    id: "job-1",
    name: "new-chapters",
  });
  assert.equal(result.notificationsCreated, 2);
  assert.deepEqual(calls, [eventId]);
  await assert.rejects(
    processor({ data: { eventId: "bad" }, id: "job-2", name: "new-chapters" }),
    /Payload notification invalide/,
  );
});
