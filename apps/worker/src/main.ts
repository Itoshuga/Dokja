import {
  CatalogSyncScheduler,
  createSyncFreshnessConfig,
  DatabaseChapterSyncPersistence,
  SeriesRefreshRequestService,
  SyncFreshnessPolicy,
  SyncSeriesChaptersService,
} from "@dokja/application";
import { createDatabase, SyncScheduleRepository } from "@dokja/database";
import {
  MangaUpdatesClient,
  MangaUpdatesNormalizer,
  MangaUpdatesProvider,
  MangaUpdatesReleaseNormalizer,
  ProviderRegistry,
} from "@dokja/providers";
import { Worker } from "bullmq";

import { createRefreshSeriesProcessor } from "./catalog-sync/processor.js";
import {
  BullMqSeriesRefreshQueue,
  CATALOG_SCHEDULER_ID,
  CATALOG_SCHEDULER_JOB_NAME,
  CATALOG_SCHEDULER_QUEUE,
  CATALOG_SYNC_QUEUE,
  createCatalogSchedulerQueue,
  createCatalogSyncQueue,
} from "./catalog-sync/queue.js";
import { createSchedulerProcessor } from "./catalog-sync/scheduler.js";
import { requireWorkerDatabaseUrl, workerEnv } from "./config/env.js";
import { createRedisConnection } from "./infrastructure/redis.js";

function createFreshnessPolicy() {
  return new SyncFreshnessPolicy(
    createSyncFreshnessConfig({
      hotFollowers: workerEnv.SYNC_HOT_FOLLOWERS,
      warmFollowers: workerEnv.SYNC_WARM_FOLLOWERS,
      coldFollowers: workerEnv.SYNC_COLD_FOLLOWERS,
      hotIntervalMinutes: workerEnv.SYNC_HOT_INTERVAL_MINUTES,
      warmIntervalMinutes: workerEnv.SYNC_WARM_INTERVAL_MINUTES,
      coldIntervalMinutes: workerEnv.SYNC_COLD_INTERVAL_MINUTES,
      dormantIntervalMinutes: workerEnv.SYNC_DORMANT_INTERVAL_MINUTES,
      jitterPercent: workerEnv.SYNC_SCHEDULE_JITTER_PERCENT,
    }),
  );
}

if (process.argv.includes("--check")) {
  createFreshnessPolicy();
  const redisUrl = new URL(workerEnv.REDIS_URL);
  console.log(
    `Configuration worker valide (Redis ${redisUrl.hostname}:${redisUrl.port || "6379"}, PostgreSQL ${workerEnv.DATABASE_URL ? "configuré" : "manquant"}).`,
  );
} else {
  const database = createDatabase(requireWorkerDatabaseUrl());
  const producerConnection = createRedisConnection("redis-producer");
  const refreshWorkerConnection = createRedisConnection("redis-refresh-worker");
  const schedulerWorkerConnection = createRedisConnection(
    "redis-scheduler-worker",
  );
  const refreshQueue = createCatalogSyncQueue(producerConnection);
  const schedulerQueue = createCatalogSchedulerQueue(producerConnection);
  const refreshRequests = new SeriesRefreshRequestService(
    new BullMqSeriesRefreshQueue(refreshQueue, workerEnv),
  );
  const scheduleRepository = new SyncScheduleRepository(database.db);
  const persistence = new DatabaseChapterSyncPersistence(database.db);
  const provider = new MangaUpdatesProvider(
    new MangaUpdatesClient({
      baseUrl: workerEnv.MANGAUPDATES_API_BASE_URL,
      timeoutMs: workerEnv.MANGAUPDATES_API_TIMEOUT_MS,
      releaseMaxPages: workerEnv.MANGAUPDATES_RELEASE_MAX_PAGES,
      releasePageDelayMs: workerEnv.MANGAUPDATES_RELEASE_PAGE_DELAY_MS,
    }),
    new MangaUpdatesNormalizer(),
    new MangaUpdatesReleaseNormalizer(),
  );
  const syncService = new SyncSeriesChaptersService(
    new ProviderRegistry([provider]),
    persistence,
    createFreshnessPolicy(),
  );
  const scheduler = new CatalogSyncScheduler(
    scheduleRepository,
    refreshRequests,
    workerEnv.SYNC_SCHEDULER_BATCH_SIZE,
  );

  const refreshWorkerReference: { current?: Worker } = {};
  const refreshWorker: Worker = new Worker(
    CATALOG_SYNC_QUEUE,
    createRefreshSeriesProcessor({
      syncService,
      scheduleRepository,
      environment: workerEnv,
      rateLimit: async (durationMs): Promise<void> => {
        if (!refreshWorkerReference.current) {
          throw new Error("Le rate limiter BullMQ n'est pas encore prêt.");
        }
        await refreshWorkerReference.current.rateLimit(durationMs);
      },
    }),
    {
      connection: refreshWorkerConnection,
      concurrency: workerEnv.SYNC_WORKER_CONCURRENCY,
      limiter: {
        max: workerEnv.SYNC_RATE_LIMIT_MAX,
        duration: workerEnv.SYNC_RATE_LIMIT_DURATION_MS,
      },
    },
  );
  refreshWorkerReference.current = refreshWorker;
  const schedulerWorker = new Worker(
    CATALOG_SCHEDULER_QUEUE,
    createSchedulerProcessor(scheduler),
    { connection: schedulerWorkerConnection, concurrency: 1 },
  );

  refreshWorker.on("error", (error) => {
    console.error(
      JSON.stringify({
        process: "refresh-worker",
        status: "error",
        error: error.message,
      }),
    );
  });
  refreshWorker.on("failed", (job, error) => {
    console.error(
      JSON.stringify({
        process: "refresh-worker",
        job: job?.name ?? "unknown",
        jobId: job?.id ?? "unknown",
        status: "failed",
        error: error.name,
      }),
    );
  });
  schedulerWorker.on("error", (error) => {
    console.error(
      JSON.stringify({
        process: "scheduler-worker",
        status: "error",
        error: error.message,
      }),
    );
  });
  schedulerWorker.on("failed", (job, error) => {
    console.error(
      JSON.stringify({
        process: "scheduler-worker",
        job: job?.name ?? "unknown",
        jobId: job?.id ?? "unknown",
        status: "failed",
        error: error.name,
      }),
    );
  });

  let isShuttingDown = false;
  const shutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(
      JSON.stringify({ process: "worker", status: "stopping", signal }),
    );

    await Promise.allSettled([refreshWorker.close(), schedulerWorker.close()]);
    await Promise.allSettled([refreshQueue.close(), schedulerQueue.close()]);
    await Promise.allSettled([
      producerConnection.quit(),
      refreshWorkerConnection.quit(),
      schedulerWorkerConnection.quit(),
    ]);
    await Promise.allSettled([database.close()]);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  await schedulerQueue.upsertJobScheduler(
    CATALOG_SCHEDULER_ID,
    { every: workerEnv.SYNC_SCHEDULER_INTERVAL_MS },
    {
      name: CATALOG_SCHEDULER_JOB_NAME,
      data: {},
      opts: {
        removeOnComplete: { age: 3_600, count: 100 },
        removeOnFail: { age: 86_400, count: 500 },
      },
    },
  );

  console.log(
    JSON.stringify({
      process: "worker",
      status: "ready",
      queue: CATALOG_SYNC_QUEUE,
      concurrency: workerEnv.SYNC_WORKER_CONCURRENCY,
      rateLimitMax: workerEnv.SYNC_RATE_LIMIT_MAX,
      rateLimitDurationMs: workerEnv.SYNC_RATE_LIMIT_DURATION_MS,
      schedulerEveryMs: workerEnv.SYNC_SCHEDULER_INTERVAL_MS,
    }),
  );
}
