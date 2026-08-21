import type { Clock, SyncSeriesChaptersService } from "@dokja/application";
import {
  CatalogSeriesNotFoundError,
  CatalogSeriesSourceMissingError,
  refreshSeriesJobSchema,
  systemClock,
} from "@dokja/application";
import type { SyncScheduleRepository } from "@dokja/database";
import {
  ProviderClientError,
  ProviderRateLimitError,
  UnsupportedProviderError,
} from "@dokja/providers";
import type { Job } from "bullmq";
import { UnrecoverableError, Worker } from "bullmq";

import type { WorkerEnvironment } from "../config/env.js";
import type { CatalogSyncJobResult } from "./queue.js";

type RefreshJob = Pick<Job, "attemptsMade" | "data" | "id" | "name" | "opts">;

export type WorkerLog = Readonly<Record<string, unknown>>;
export type WorkerLogger = Readonly<{
  info: (entry: WorkerLog) => void;
  error: (entry: WorkerLog) => void;
}>;

export type RefreshProcessorDependencies = Readonly<{
  syncService: SyncSeriesChaptersService;
  scheduleRepository: Pick<
    SyncScheduleRepository,
    "markSyncAttempt" | "recordSyncFailure"
  >;
  environment: WorkerEnvironment;
  rateLimit: (durationMs: number) => Promise<void>;
  clock?: Clock;
  logger?: WorkerLogger;
}>;

const consoleLogger: WorkerLogger = {
  info: (entry) => console.log(JSON.stringify(entry)),
  error: (entry) => console.error(JSON.stringify(entry)),
};

function errorReason(error: unknown): string {
  if (error instanceof ProviderClientError) return error.code;
  if (error instanceof Error) return error.name;
  return "UNKNOWN_ERROR";
}

export function isPermanentSyncError(error: unknown): boolean {
  return (
    error instanceof CatalogSeriesNotFoundError ||
    error instanceof CatalogSeriesSourceMissingError ||
    error instanceof UnsupportedProviderError ||
    (error instanceof ProviderClientError && !error.retryable)
  );
}

function failureDelayMs(
  attempt: number,
  maxAttempts: number,
  environment: WorkerEnvironment,
  error: unknown,
): number {
  if (
    error instanceof ProviderRateLimitError &&
    typeof error.retryAfterSeconds === "number"
  ) {
    return Math.max(1_000, error.retryAfterSeconds * 1_000);
  }
  if (isPermanentSyncError(error) || attempt >= maxAttempts) {
    return environment.SYNC_DORMANT_INTERVAL_MINUTES * 60 * 1_000;
  }
  return environment.SYNC_BACKOFF_BASE_MS * 2 ** Math.max(0, attempt - 1);
}

export function createRefreshSeriesProcessor({
  syncService,
  scheduleRepository,
  environment,
  rateLimit,
  clock = systemClock,
  logger = consoleLogger,
}: RefreshProcessorDependencies) {
  return async (job: RefreshJob): Promise<CatalogSyncJobResult> => {
    const validation = refreshSeriesJobSchema.safeParse(job.data);
    if (!validation.success) {
      logger.error({
        job: job.name,
        jobId: job.id,
        status: "failed",
        reason: "INVALID_JOB_PAYLOAD",
      });
      throw new UnrecoverableError("Payload refresh-series invalide.");
    }

    const { seriesId } = validation.data;
    const attempt = job.attemptsMade + 1;
    const maxAttempts = job.opts.attempts ?? environment.SYNC_MAX_ATTEMPTS;
    const startedAt = clock.now();

    logger.info({
      job: job.name,
      jobId: job.id,
      seriesId,
      attempt,
      status: "started",
    });
    await scheduleRepository.markSyncAttempt(
      seriesId,
      "MANGA_UPDATES",
      startedAt,
    );

    try {
      const result = await syncService.execute(seriesId);
      const durationMs = clock.now().getTime() - startedAt.getTime();
      logger.info({
        job: job.name,
        jobId: job.id,
        seriesId,
        attempt,
        status: "success",
        chaptersCreated: result.chaptersCreated,
        releasesCreated: result.releasesCreated,
        durationMs,
      });
      if (result.discoveryEventId) {
        logger.info({
          event: "chapter-discovered",
          eventId: result.discoveryEventId,
          seriesId,
          newChapters: result.chaptersCreated,
        });
      } else if (
        result.syncMode === "INITIAL_BACKFILL" &&
        result.chaptersCreated > 0
      ) {
        logger.info({
          event: "initial-chapter-backfill",
          seriesId,
          chapters: result.chaptersCreated,
        });
      }
      return result;
    } catch (error) {
      const nextSyncAt = new Date(
        startedAt.getTime() +
          failureDelayMs(attempt, maxAttempts, environment, error),
      );
      await scheduleRepository.recordSyncFailure(seriesId, "MANGA_UPDATES", {
        attemptedAt: startedAt,
        nextSyncAt,
        error: error instanceof Error ? error.message : "Erreur inconnue",
      });
      logger.error({
        job: job.name,
        jobId: job.id,
        seriesId,
        attempt,
        status: "failed",
        reason: errorReason(error),
        nextSyncAt: nextSyncAt.toISOString(),
      });

      if (error instanceof ProviderRateLimitError) {
        await rateLimit(
          failureDelayMs(attempt, maxAttempts, environment, error),
        );
        throw Worker.RateLimitError();
      }
      if (isPermanentSyncError(error)) {
        throw new UnrecoverableError(
          error instanceof Error ? error.message : "Erreur non récupérable.",
        );
      }
      throw error;
    }
  };
}
