import { config } from "dotenv";
import { resolve } from "node:path";
import { DEFAULT_SYNC_FRESHNESS_ENVIRONMENT } from "@dokja/application";
import { z } from "zod";

config({ path: resolve(process.cwd(), "../../.env"), quiet: true });

const workerEnvSchema = z.object({
  REDIS_URL: z.url().default("redis://localhost:6379"),
  DATABASE_URL: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.url().optional(),
  ),
  MANGAUPDATES_API_BASE_URL: z.url().default("https://api.mangaupdates.com/v1"),
  MANGAUPDATES_API_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(30_000)
    .default(8_000),
  MANGAUPDATES_RELEASE_MAX_PAGES: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(20),
  MANGAUPDATES_RELEASE_PAGE_DELAY_MS: z.coerce
    .number()
    .int()
    .min(0)
    .max(5_000)
    .default(250),
  SYNC_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(2),
  SYNC_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(2),
  SYNC_RATE_LIMIT_DURATION_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .default(60_000),
  SYNC_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  SYNC_BACKOFF_BASE_MS: z.coerce.number().int().min(1_000).default(30_000),
  SYNC_BACKOFF_JITTER: z.coerce.number().min(0).max(1).default(0.5),
  SYNC_SCHEDULER_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(10_000)
    .default(60_000),
  SYNC_SCHEDULER_BATCH_SIZE: z.coerce
    .number()
    .int()
    .min(1)
    .max(1_000)
    .default(100),
  SYNC_HOT_FOLLOWERS: z.coerce
    .number()
    .int()
    .min(1)
    .default(DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.hotFollowers),
  SYNC_WARM_FOLLOWERS: z.coerce
    .number()
    .int()
    .min(1)
    .default(DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.warmFollowers),
  SYNC_COLD_FOLLOWERS: z.coerce
    .number()
    .int()
    .min(1)
    .default(DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.coldFollowers),
  SYNC_HOT_INTERVAL_MINUTES: z.coerce
    .number()
    .int()
    .min(1)
    .default(DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.hotIntervalMinutes),
  SYNC_WARM_INTERVAL_MINUTES: z.coerce
    .number()
    .int()
    .min(1)
    .default(DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.warmIntervalMinutes),
  SYNC_COLD_INTERVAL_MINUTES: z.coerce
    .number()
    .int()
    .min(1)
    .default(DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.coldIntervalMinutes),
  SYNC_DORMANT_INTERVAL_MINUTES: z.coerce
    .number()
    .int()
    .min(1)
    .default(DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.dormantIntervalMinutes),
  SYNC_SCHEDULE_JITTER_PERCENT: z.coerce
    .number()
    .min(0)
    .max(50)
    .default(DEFAULT_SYNC_FRESHNESS_ENVIRONMENT.jitterPercent),
});

const result = workerEnvSchema.safeParse(process.env);

if (!result.success) {
  throw new Error(
    `Configuration worker invalide :\n${z.prettifyError(result.error)}`,
  );
}

export const workerEnv = result.data;

export type WorkerEnvironment = typeof workerEnv;

export function requireWorkerDatabaseUrl(): string {
  if (!workerEnv.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL est requise pour exécuter le worker de synchronisation.",
    );
  }
  return workerEnv.DATABASE_URL;
}
