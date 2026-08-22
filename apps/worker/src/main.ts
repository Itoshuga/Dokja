import {
  CatalogSyncScheduler,
  CreateNewChapterNotificationsService,
  createSyncFreshnessConfig,
  DatabaseChapterSyncPersistence,
  SeriesRefreshRequestService,
  SyncFreshnessPolicy,
  SyncSeriesChaptersService,
} from "@dokja/application";
import {
  createDatabase,
  NotificationRepository,
  OutboxRepository,
  PushRepository,
  SyncScheduleRepository,
} from "@dokja/database";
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
import {
  getWebPushVapidConfig,
  requireWorkerDatabaseUrl,
  workerEnv,
} from "./config/env.js";
import { createRedisConnection } from "./infrastructure/redis.js";
import { createOutboxDispatcherProcessor } from "./notifications/dispatcher.js";
import { createNewChapterNotificationProcessor } from "./notifications/processor.js";
import {
  BullMqNotificationQueue,
  createNotificationQueue,
  createOutboxDispatchQueue,
  NOTIFICATION_QUEUE,
  OUTBOX_DISPATCH_JOB_NAME,
  OUTBOX_DISPATCH_QUEUE,
  OUTBOX_DISPATCH_SCHEDULER_ID,
} from "./notifications/queue.js";
import { createPushDispatcherProcessor } from "./push/dispatcher.js";
import { createWebPushProcessor } from "./push/processor.js";
import {
  BullMqPushDeliveryQueue,
  createWebPushBackoffStrategy,
  createPushDeliveryQueue,
  createPushDispatchQueue,
  PUSH_DELIVERY_QUEUE,
  PUSH_DISPATCH_JOB_NAME,
  PUSH_DISPATCH_QUEUE,
  PUSH_DISPATCH_SCHEDULER_ID,
} from "./push/queue.js";
import { WebPushGateway } from "./push/web-push-gateway.js";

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
  const webPush = getWebPushVapidConfig();
  const redisUrl = new URL(workerEnv.REDIS_URL);
  console.log(
    `Configuration worker valide (Redis ${redisUrl.hostname}:${redisUrl.port || "6379"}, PostgreSQL ${workerEnv.DATABASE_URL ? "configuré" : "manquant"}, Web Push ${webPush ? "configuré" : "désactivé"}).`,
  );
} else {
  const webPushVapid = getWebPushVapidConfig();
  const database = createDatabase(requireWorkerDatabaseUrl());
  const producerConnection = createRedisConnection("redis-producer");
  const refreshWorkerConnection = createRedisConnection("redis-refresh-worker");
  const schedulerWorkerConnection = createRedisConnection(
    "redis-scheduler-worker",
  );
  const notificationWorkerConnection = createRedisConnection(
    "redis-notification-worker",
  );
  const outboxWorkerConnection = createRedisConnection("redis-outbox-worker");
  const refreshQueue = createCatalogSyncQueue(producerConnection);
  const schedulerQueue = createCatalogSchedulerQueue(producerConnection);
  const notificationQueue = createNotificationQueue(producerConnection);
  const outboxDispatchQueue = createOutboxDispatchQueue(producerConnection);
  const refreshRequests = new SeriesRefreshRequestService(
    new BullMqSeriesRefreshQueue(refreshQueue, workerEnv),
  );
  const scheduleRepository = new SyncScheduleRepository(database.db);
  const notificationRepository = new NotificationRepository(database.db);
  const outboxRepository = new OutboxRepository(database.db);
  const pushRepository = new PushRepository(database.db);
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
  const notificationService = new CreateNewChapterNotificationsService(
    notificationRepository,
    workerEnv.NOTIFICATION_FANOUT_BATCH_SIZE,
  );
  const notificationQueueAdapter = new BullMqNotificationQueue(
    notificationQueue,
    workerEnv,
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
  const notificationWorker = new Worker(
    NOTIFICATION_QUEUE,
    createNewChapterNotificationProcessor(notificationService),
    {
      connection: notificationWorkerConnection,
      concurrency: workerEnv.NOTIFICATION_WORKER_CONCURRENCY,
    },
  );
  const outboxWorker = new Worker(
    OUTBOX_DISPATCH_QUEUE,
    createOutboxDispatcherProcessor({
      outbox: outboxRepository,
      notificationQueue: notificationQueueAdapter,
      environment: workerEnv,
    }),
    { connection: outboxWorkerConnection, concurrency: 1 },
  );
  const pushRuntime = webPushVapid
    ? (() => {
        const deliveryConnection = createRedisConnection(
          "redis-web-push-worker",
        );
        const dispatchConnection = createRedisConnection(
          "redis-web-push-dispatcher",
        );
        const deliveryQueue = createPushDeliveryQueue(producerConnection);
        const dispatchQueue = createPushDispatchQueue(producerConnection);
        const deliveryQueueAdapter = new BullMqPushDeliveryQueue(
          deliveryQueue,
          workerEnv,
        );
        const deliveryWorker = new Worker(
          PUSH_DELIVERY_QUEUE,
          createWebPushProcessor({
            repository: pushRepository,
            sender: new WebPushGateway(webPushVapid),
            environment: workerEnv,
          }),
          {
            connection: deliveryConnection,
            concurrency: workerEnv.WEB_PUSH_WORKER_CONCURRENCY,
            settings: {
              backoffStrategy: createWebPushBackoffStrategy(workerEnv),
            },
          },
        );
        const dispatchWorker = new Worker(
          PUSH_DISPATCH_QUEUE,
          createPushDispatcherProcessor({
            repository: pushRepository,
            queue: deliveryQueueAdapter,
            environment: workerEnv,
          }),
          { connection: dispatchConnection, concurrency: 1 },
        );
        return {
          deliveryConnection,
          deliveryQueue,
          deliveryWorker,
          dispatchConnection,
          dispatchQueue,
          dispatchWorker,
        };
      })()
    : null;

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
  notificationWorker.on("error", (error) => {
    console.error(
      JSON.stringify({
        process: "notification-worker",
        status: "error",
        error: error.message,
      }),
    );
  });
  notificationWorker.on("failed", (job, error) => {
    console.error(
      JSON.stringify({
        process: "notification-worker",
        job: job?.name ?? "unknown",
        jobId: job?.id ?? "unknown",
        status: "failed",
        error: error.name,
      }),
    );
  });
  outboxWorker.on("error", (error) => {
    console.error(
      JSON.stringify({
        process: "outbox-worker",
        status: "error",
        error: error.message,
      }),
    );
  });
  outboxWorker.on("failed", (job, error) => {
    console.error(
      JSON.stringify({
        process: "outbox-worker",
        job: job?.name ?? "unknown",
        jobId: job?.id ?? "unknown",
        status: "failed",
        error: error.name,
      }),
    );
  });
  for (const worker of pushRuntime
    ? [pushRuntime.deliveryWorker, pushRuntime.dispatchWorker]
    : []) {
    worker.on("error", (error) => {
      console.error(
        JSON.stringify({
          process: "web-push-worker",
          status: "error",
          error: error.message,
        }),
      );
    });
    worker.on("failed", (job, error) => {
      console.error(
        JSON.stringify({
          process: "web-push-worker",
          job: job?.name ?? "unknown",
          jobId: job?.id ?? "unknown",
          status: "failed",
          error: error.name,
        }),
      );
    });
  }

  let isShuttingDown = false;
  const shutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(
      JSON.stringify({ process: "worker", status: "stopping", signal }),
    );

    await Promise.allSettled([
      refreshWorker.close(),
      schedulerWorker.close(),
      notificationWorker.close(),
      outboxWorker.close(),
      ...(pushRuntime
        ? [
            pushRuntime.deliveryWorker.close(),
            pushRuntime.dispatchWorker.close(),
          ]
        : []),
    ]);
    await Promise.allSettled([
      refreshQueue.close(),
      schedulerQueue.close(),
      notificationQueue.close(),
      outboxDispatchQueue.close(),
      ...(pushRuntime
        ? [pushRuntime.deliveryQueue.close(), pushRuntime.dispatchQueue.close()]
        : []),
    ]);
    await Promise.allSettled([
      producerConnection.quit(),
      refreshWorkerConnection.quit(),
      schedulerWorkerConnection.quit(),
      notificationWorkerConnection.quit(),
      outboxWorkerConnection.quit(),
      ...(pushRuntime
        ? [
            pushRuntime.deliveryConnection.quit(),
            pushRuntime.dispatchConnection.quit(),
          ]
        : []),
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
  await outboxDispatchQueue.upsertJobScheduler(
    OUTBOX_DISPATCH_SCHEDULER_ID,
    { every: workerEnv.OUTBOX_DISPATCH_INTERVAL_MS },
    {
      name: OUTBOX_DISPATCH_JOB_NAME,
      data: {},
      opts: {
        removeOnComplete: { age: 3_600, count: 100 },
        removeOnFail: { age: 86_400, count: 500 },
      },
    },
  );
  if (pushRuntime) {
    await pushRuntime.dispatchQueue.upsertJobScheduler(
      PUSH_DISPATCH_SCHEDULER_ID,
      { every: workerEnv.WEB_PUSH_DISPATCH_INTERVAL_MS },
      {
        name: PUSH_DISPATCH_JOB_NAME,
        data: {},
        opts: {
          removeOnComplete: { age: 3_600, count: 100 },
          removeOnFail: { age: 86_400, count: 500 },
        },
      },
    );
  }

  console.log(
    JSON.stringify({
      process: "worker",
      status: "ready",
      queue: CATALOG_SYNC_QUEUE,
      concurrency: workerEnv.SYNC_WORKER_CONCURRENCY,
      rateLimitMax: workerEnv.SYNC_RATE_LIMIT_MAX,
      rateLimitDurationMs: workerEnv.SYNC_RATE_LIMIT_DURATION_MS,
      schedulerEveryMs: workerEnv.SYNC_SCHEDULER_INTERVAL_MS,
      outboxDispatcherEveryMs: workerEnv.OUTBOX_DISPATCH_INTERVAL_MS,
      notificationBatchSize: workerEnv.NOTIFICATION_FANOUT_BATCH_SIZE,
      webPush: webPushVapid ? "enabled" : "disabled",
      webPushConcurrency: webPushVapid
        ? workerEnv.WEB_PUSH_WORKER_CONCURRENCY
        : 0,
    }),
  );
}
