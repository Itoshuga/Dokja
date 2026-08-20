import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { Queue, QueueEvents, Worker } from "bullmq";
import { Redis } from "ioredis";

import { BullMqSeriesRefreshQueue } from "../src/catalog-sync/queue.js";
import { workerEnv } from "../src/config/env.js";

const seriesId = "00000000-0000-4000-8000-000000000001";

function redisConnection() {
  const connection = new Redis(workerEnv.REDIS_URL, {
    connectTimeout: 500,
    lazyConnect: true,
    maxRetriesPerRequest: null,
    retryStrategy: () => null,
  });
  connection.on("error", () => undefined);
  return connection;
}

test(
  "Redis integration deduplicates active jobs and permits a later refresh",
  { timeout: 10_000 },
  async (context) => {
    const probe = redisConnection();
    try {
      await probe.connect();
      await probe.ping();
    } catch {
      probe.disconnect();
      context.skip("Redis local indisponible");
      return;
    }
    await probe.quit();

    const queueName = `dokja-test-${randomUUID()}`;
    const producer = redisConnection();
    const consumer = redisConnection();
    const eventsConnection = redisConnection();
    const queue = new Queue(queueName, { connection: producer });
    const events = new QueueEvents(queueName, { connection: eventsConnection });
    const adapter = new BullMqSeriesRefreshQueue(queue as never, workerEnv);
    let worker: Worker | undefined;

    try {
      const first = await adapter.enqueue({ seriesId });
      const duplicate = await adapter.enqueue({ seriesId });
      assert.equal(first.enqueued, true);
      assert.equal(duplicate.enqueued, false);
      assert.equal(duplicate.jobId, first.jobId);
      assert.equal(await queue.getWaitingCount(), 1);

      worker = new Worker(queueName, async () => ({ ok: true }), {
        connection: consumer,
      });
      await events.waitUntilReady();
      const firstJob = await queue.getJob(first.jobId);
      assert.ok(firstJob);
      await firstJob.waitUntilFinished(events, 5_000);

      const later = await adapter.enqueue({ seriesId });
      assert.equal(later.enqueued, true);
      assert.notEqual(later.jobId, first.jobId);
    } finally {
      await worker?.close();
      await queue.drain(true);
      await queue.clean(0, 1_000, "completed");
      await events.close();
      await queue.close();
      await Promise.allSettled([
        producer.quit(),
        consumer.quit(),
        eventsConnection.quit(),
      ]);
    }
  },
);
