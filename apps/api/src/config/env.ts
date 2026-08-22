import { z } from "zod";
import { DEFAULT_SYNC_FRESHNESS_ENVIRONMENT } from "@dokja/application";

const emptyStringToUndefined = (value: unknown) =>
  value === "" ? undefined : value;

const optionalUrl = z.preprocess(emptyStringToUndefined, z.url().optional());
const optionalSecret = z.preprocess(
  emptyStringToUndefined,
  z.string().min(1).optional(),
);
const optionalVapidPublicKey = z.preprocess(
  emptyStringToUndefined,
  z
    .string()
    .min(40)
    .max(200)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
);

const apiEnvSchema = z.object({
  API_PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
  WEB_ORIGIN: z.url().default("http://localhost:3000"),
  DATABASE_URL: optionalUrl,
  REDIS_URL: z.url().default("redis://localhost:6379"),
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
  SUPABASE_URL: optionalUrl,
  SUPABASE_ANON_KEY: optionalSecret,
  SUPABASE_SERVICE_ROLE_KEY: optionalSecret,
  WEB_PUSH_VAPID_PUBLIC_KEY: optionalVapidPublicKey,
});

export type ApiEnvironment = z.infer<typeof apiEnvSchema>;

export function validateApiEnvironment(
  values: Record<string, unknown>,
): ApiEnvironment {
  const result = apiEnvSchema.safeParse(values);

  if (!result.success) {
    throw new Error(
      `Configuration API invalide :\n${z.prettifyError(result.error)}`,
    );
  }

  return result.data;
}
