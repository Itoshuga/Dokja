import assert from "node:assert/strict";
import test from "node:test";

import {
  CatalogSyncScheduler,
  SeriesRefreshRequestService,
} from "../src/index.js";
import type { DueSeriesReader, SeriesRefreshQueue } from "../src/index.js";

const dueId = "00000000-0000-4000-8000-000000000001";
const duplicateId = "00000000-0000-4000-8000-000000000002";

test("the scheduler enqueues only IDs returned as due by PostgreSQL", async () => {
  const queryCalls: unknown[][] = [];
  const enqueued: string[] = [];
  const reader: DueSeriesReader = {
    findDueSeries: (provider, now, limit) => {
      queryCalls.push([provider, now, limit]);
      return Promise.resolve([dueId, duplicateId]);
    },
  };
  const queue: SeriesRefreshQueue = {
    enqueue: ({ seriesId }) => {
      enqueued.push(seriesId);
      return Promise.resolve({
        enqueued: seriesId === dueId,
        jobId: `job-${seriesId}`,
        deduplicationId: `refresh-series-${seriesId}`,
      });
    },
  };
  const now = new Date("2026-08-20T12:00:00.000Z");
  const scheduler = new CatalogSyncScheduler(
    reader,
    new SeriesRefreshRequestService(queue),
    100,
    { now: () => now },
  );

  assert.deepEqual(await scheduler.runCycle(), {
    due: 2,
    enqueued: 1,
    duplicates: 1,
  });
  assert.deepEqual(queryCalls, [["MANGA_UPDATES", now, 100]]);
  assert.deepEqual(enqueued, [dueId, duplicateId]);
});

test("an empty due query creates no refresh job", async () => {
  let enqueueCount = 0;
  const scheduler = new CatalogSyncScheduler(
    { findDueSeries: () => Promise.resolve([]) },
    new SeriesRefreshRequestService({
      enqueue: () => {
        enqueueCount += 1;
        return Promise.reject(new Error("must not be called"));
      },
    }),
    25,
  );

  assert.deepEqual(await scheduler.runCycle(), {
    due: 0,
    enqueued: 0,
    duplicates: 0,
  });
  assert.equal(enqueueCount, 0);
});

test("opportunistic refresh validates the series ID before enqueue", async () => {
  let enqueueCount = 0;
  const requests = new SeriesRefreshRequestService({
    enqueue: (data) => {
      enqueueCount += 1;
      return Promise.resolve({
        enqueued: true,
        jobId: "job-1",
        deduplicationId: `refresh-series-${data.seriesId}`,
      });
    },
  });

  assert.throws(() => requests.requestSeriesRefresh("not-a-uuid"));
  assert.equal(enqueueCount, 0);
  await requests.requestSeriesRefresh(dueId);
  assert.equal(enqueueCount, 1);
});
