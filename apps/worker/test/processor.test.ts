import assert from "node:assert/strict";
import test from "node:test";

import type { SyncSeriesChaptersService } from "@dokja/application";
import { CatalogSeriesSourceMissingError } from "@dokja/application";
import {
  ProviderRateLimitError,
  ProviderUnavailableError,
} from "@dokja/providers";
import { UnrecoverableError } from "bullmq";

import { createRefreshSeriesProcessor } from "../src/catalog-sync/processor.js";
import { workerEnv } from "../src/config/env.js";

const seriesId = "00000000-0000-4000-8000-000000000001";
const now = new Date("2026-08-20T12:00:00.000Z");

function successResult(chaptersCreated = 0) {
  return {
    seriesId,
    provider: "MANGA_UPDATES" as const,
    receivedReleases: 22,
    resolvedReleases: 22,
    unresolvedReleases: 0,
    duplicateReleases: 0,
    chaptersDetected: 22,
    chaptersCreated,
    chaptersExisting: 22 - chaptersCreated,
    createdChapterIds:
      chaptersCreated > 0 ? ["00000000-0000-4000-8000-000000000022"] : [],
    discoveryEventId:
      chaptersCreated > 0 ? "00000000-0000-4000-8000-000000000099" : null,
    syncMode: "INCREMENTAL_SYNC" as const,
    releasesCreated: chaptersCreated,
    releasesExisting: 22 - chaptersCreated,
    syncedAt: now,
    nextSyncAt: new Date("2026-08-20T12:15:00.000Z"),
    syncTier: "HOT" as const,
    providerPagination: {
      pagesFetched: 1,
      perPage: 100,
      totalItems: 22,
      totalPages: 1,
      truncated: false,
    },
    unresolvedDetails: [],
    unresolvedDetailsTruncated: false,
  };
}

function createHarness(execute: (id: string) => Promise<unknown>) {
  const attempts: unknown[] = [];
  const failures: unknown[] = [];
  const rateLimits: number[] = [];
  const logs: unknown[] = [];
  const processor = createRefreshSeriesProcessor({
    syncService: { execute } as unknown as SyncSeriesChaptersService,
    scheduleRepository: {
      markSyncAttempt: (...args: unknown[]) => {
        attempts.push(args);
        return Promise.resolve();
      },
      recordSyncFailure: (...args: unknown[]) => {
        failures.push(args);
        return Promise.resolve();
      },
    },
    environment: workerEnv,
    rateLimit: (durationMs) => {
      rateLimits.push(durationMs);
      return Promise.resolve();
    },
    clock: { now: () => now },
    logger: {
      info: (entry) => logs.push(entry),
      error: (entry) => logs.push(entry),
    },
  });

  return { processor, attempts, failures, rateLimits, logs };
}

function job(data: unknown, attemptsMade = 0) {
  return {
    id: "job-1",
    name: "refresh-series",
    data,
    attemptsMade,
    opts: { attempts: workerEnv.SYNC_MAX_ATTEMPTS },
  };
}

test("a valid job calls the shared service and logs a durable discovery", async () => {
  const calls: string[] = [];
  const harness = createHarness((id) => {
    calls.push(id);
    return Promise.resolve(successResult(1));
  });

  const result = await harness.processor(job({ seriesId }) as never);

  assert.equal(result.chaptersCreated, 1);
  assert.deepEqual(calls, [seriesId]);
  assert.equal(harness.attempts.length, 1);
  assert.ok(
    harness.logs.some(
      (entry) => (entry as { event?: string }).event === "chapter-discovered",
    ),
  );
});

test("an invalid payload is permanent and never calls the service", async () => {
  let calls = 0;
  const harness = createHarness(() => {
    calls += 1;
    return Promise.resolve(successResult());
  });

  await assert.rejects(
    harness.processor(job({ seriesId: "invalid" }) as never),
    UnrecoverableError,
  );
  assert.equal(calls, 0);
  assert.equal(harness.attempts.length, 0);
});

test("a provider outage remains retryable", async () => {
  const outage = new ProviderUnavailableError("temporary outage", 503);
  const harness = createHarness(() => Promise.reject(outage));

  await assert.rejects(
    harness.processor(job({ seriesId }) as never),
    (error) => error === outage,
  );
  assert.equal(harness.failures.length, 1);
});

test("a missing MangaUpdates source becomes unrecoverable", async () => {
  const harness = createHarness(() =>
    Promise.reject(
      new CatalogSeriesSourceMissingError(seriesId, "MANGA_UPDATES"),
    ),
  );

  await assert.rejects(
    harness.processor(job({ seriesId }) as never),
    UnrecoverableError,
  );
  assert.equal(harness.failures.length, 1);
});

test("a 429 honors Retry-After through BullMQ manual rate limiting", async () => {
  const harness = createHarness(() =>
    Promise.reject(new ProviderRateLimitError("slow down", 42)),
  );

  await assert.rejects(
    harness.processor(job({ seriesId }) as never),
    (error: unknown) =>
      error instanceof Error && error.name === "RateLimitError",
  );
  assert.deepEqual(harness.rateLimits, [42_000]);
  assert.equal(harness.failures.length, 1);
});

test("two successful runs expose one creation then an idempotent repeat", async () => {
  let call = 0;
  const harness = createHarness(() =>
    Promise.resolve(successResult(call++ === 0 ? 1 : 0)),
  );

  const first = await harness.processor(job({ seriesId }) as never);
  const repeated = await harness.processor(job({ seriesId }) as never);
  assert.equal(first.chaptersCreated, 1);
  assert.equal(repeated.chaptersCreated, 0);
});
