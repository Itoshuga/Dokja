import { randomUUID } from "node:crypto";
import type {
  RefreshEnqueueResult,
  RefreshSeriesJob,
  SchedulerCycleResult,
  SeriesRefreshQueue,
  SyncSeriesChaptersService,
} from "@dokja/application";
import { REFRESH_SERIES_JOB_NAME } from "@dokja/application";
import type { JobsOptions } from "bullmq";
import { Queue } from "bullmq";
import type { Redis } from "ioredis";

import type { WorkerEnvironment } from "../config/env.js";

export const CATALOG_SYNC_QUEUE = "catalog-sync";
export const CATALOG_SCHEDULER_QUEUE = "catalog-sync-scheduler";
export const CATALOG_SCHEDULER_ID = "catalog-sync-global-scan";
export const CATALOG_SCHEDULER_JOB_NAME = "scan-due-series";

export type CatalogSyncJobResult = Awaited<
  ReturnType<SyncSeriesChaptersService["execute"]>
>;

export type CatalogSchedulerResult = SchedulerCycleResult;

export function refreshDeduplicationId(seriesId: string): string {
  return `${REFRESH_SERIES_JOB_NAME}-${seriesId}`;
}

export function createRefreshJobOptions(
  seriesId: string,
  environment: WorkerEnvironment,
  jobUuid: string = randomUUID(),
): JobsOptions {
  return {
    attempts: environment.SYNC_MAX_ATTEMPTS,
    backoff: {
      type: "exponential",
      delay: environment.SYNC_BACKOFF_BASE_MS,
      jitter: environment.SYNC_BACKOFF_JITTER,
    },
    deduplication: { id: refreshDeduplicationId(seriesId) },
    jobId: `${REFRESH_SERIES_JOB_NAME}-${seriesId}-${jobUuid}`,
    removeOnComplete: { age: 3_600, count: 1_000 },
    removeOnFail: { age: 86_400, count: 5_000 },
  };
}

export function createCatalogSyncQueue(connection: Redis) {
  return new Queue<RefreshSeriesJob, CatalogSyncJobResult, string>(
    CATALOG_SYNC_QUEUE,
    { connection },
  );
}

export function createCatalogSchedulerQueue(connection: Redis) {
  return new Queue<Record<string, never>, CatalogSchedulerResult, string>(
    CATALOG_SCHEDULER_QUEUE,
    { connection },
  );
}

type CatalogSyncQueue = ReturnType<typeof createCatalogSyncQueue>;

export class BullMqSeriesRefreshQueue implements SeriesRefreshQueue {
  constructor(
    private readonly queue: Pick<CatalogSyncQueue, "add">,
    private readonly environment: WorkerEnvironment,
    private readonly uuid: () => string = randomUUID,
  ) {}

  async enqueue(data: RefreshSeriesJob): Promise<RefreshEnqueueResult> {
    const options = createRefreshJobOptions(
      data.seriesId,
      this.environment,
      this.uuid(),
    );
    const proposedJobId = options.jobId;
    if (typeof proposedJobId !== "string") {
      throw new Error("Le job ID de refresh n'a pas été généré.");
    }

    const job = await this.queue.add(REFRESH_SERIES_JOB_NAME, data, options);
    const jobId = String(job.id);

    return {
      enqueued: jobId === proposedJobId,
      jobId,
      deduplicationId: refreshDeduplicationId(data.seriesId),
    };
  }
}
