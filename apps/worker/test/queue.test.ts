import assert from "node:assert/strict";
import test from "node:test";

import { workerEnv } from "../src/config/env.js";
import {
  BullMqSeriesRefreshQueue,
  createRefreshJobOptions,
  refreshDeduplicationId,
} from "../src/catalog-sync/queue.js";
import {
  BullMqNotificationQueue,
  notificationJobOptions,
} from "../src/notifications/queue.js";
import {
  createWebPushBackoffStrategy,
  pushDeliveryJobOptions,
  WEB_PUSH_BACKOFF_TYPE,
  WebPushRetryError,
} from "../src/push/queue.js";

const seriesId = "00000000-0000-4000-8000-000000000001";

test("refresh job options use native exponential jitter and terminal retention", () => {
  const options = createRefreshJobOptions(seriesId, workerEnv, "job-uuid");

  assert.equal(options.attempts, workerEnv.SYNC_MAX_ATTEMPTS);
  assert.deepEqual(options.backoff, {
    type: "exponential",
    delay: workerEnv.SYNC_BACKOFF_BASE_MS,
    jitter: workerEnv.SYNC_BACKOFF_JITTER,
  });
  assert.deepEqual(options.deduplication, {
    id: refreshDeduplicationId(seriesId),
  });
  assert.equal(options.jobId, `refresh-series-${seriesId}-job-uuid`);
  assert.deepEqual(options.removeOnComplete, { age: 3_600, count: 1_000 });
  assert.deepEqual(options.removeOnFail, { age: 86_400, count: 5_000 });
});

test("the adapter reports atomically deduplicated additions", async () => {
  let winningJobId: string | undefined;
  const calls: unknown[] = [];
  const queue = {
    getJob: () => Promise.resolve(undefined),
    add: (_name: string, _data: unknown, options: { jobId?: string }) => {
      calls.push(options);
      winningJobId ??= options.jobId;
      return Promise.resolve({ id: winningJobId });
    },
  };
  const uuids = ["first", "second", "third"];
  const adapter = new BullMqSeriesRefreshQueue(
    queue as never,
    workerEnv,
    () => uuids.shift() ?? "unexpected",
  );

  const results = await Promise.all([
    adapter.enqueue({ seriesId }),
    adapter.enqueue({ seriesId }),
    adapter.enqueue({ seriesId }),
  ]);

  assert.deepEqual(
    results.map(({ enqueued }) => enqueued),
    [true, false, false],
  );
  assert.equal(calls.length, 3);
  assert.ok(
    calls.every(
      (options) =>
        (options as { deduplication: { id: string } }).deduplication.id ===
        refreshDeduplicationId(seriesId),
    ),
  );
});

test("a terminally failed notification job is retried while its outbox event remains pending", async () => {
  let retries = 0;
  const eventId = "00000000-0000-4000-8000-000000000099";
  const queue = {
    add: () => Promise.reject(new Error("should not add a duplicate job")),
    getJob: () =>
      Promise.resolve({
        id: `new-chapters-${eventId}`,
        getState: () => Promise.resolve("failed"),
        retry: () => {
          retries += 1;
          return Promise.resolve();
        },
      }),
  };
  const adapter = new BullMqNotificationQueue(queue as never, workerEnv);

  assert.equal(await adapter.enqueue(eventId), `new-chapters-${eventId}`);
  assert.equal(retries, 1);
});

test("notification jobs use a stable event id for outbox redispatch", () => {
  const eventId = "00000000-0000-4000-8000-000000000099";
  const options = notificationJobOptions(eventId, workerEnv);
  assert.equal(options.jobId, `new-chapters-${eventId}`);
  assert.equal(options.attempts, workerEnv.NOTIFICATION_MAX_ATTEMPTS);
  assert.deepEqual(options.backoff, {
    type: "exponential",
    delay: workerEnv.NOTIFICATION_BACKOFF_BASE_MS,
  });
});

test("web push delivery jobs use stable ids and Retry-After aware retry", () => {
  const options = pushDeliveryJobOptions(seriesId, workerEnv);
  assert.equal(options.jobId, `deliver-web-push-${seriesId}`);
  assert.equal(options.attempts, workerEnv.WEB_PUSH_MAX_ATTEMPTS);
  assert.deepEqual(options.backoff, {
    type: WEB_PUSH_BACKOFF_TYPE,
    delay: workerEnv.WEB_PUSH_BACKOFF_BASE_MS,
  });
  const strategy = createWebPushBackoffStrategy(workerEnv);
  assert.equal(
    strategy(2, WEB_PUSH_BACKOFF_TYPE, new WebPushRetryError(1, 60_000)),
    Math.max(workerEnv.WEB_PUSH_BACKOFF_BASE_MS * 2, 60_000),
  );
});
