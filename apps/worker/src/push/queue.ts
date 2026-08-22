import type { BackoffStrategy, JobsOptions } from "bullmq";
import { Queue } from "bullmq";
import type { Redis } from "ioredis";

import type { WorkerEnvironment } from "../config/env.js";

export const PUSH_DELIVERY_QUEUE = "web-push-delivery";
export const PUSH_DELIVERY_JOB_NAME = "deliver-web-push";
export const PUSH_DISPATCH_QUEUE = "web-push-dispatch";
export const PUSH_DISPATCH_JOB_NAME = "dispatch-pending-web-push";
export const PUSH_DISPATCH_SCHEDULER_ID = "web-push-global-scan";
export const WEB_PUSH_BACKOFF_TYPE = "web-push-retry-after";

export type PushDeliveryJob = Readonly<{ notificationId: string }>;

export class WebPushRetryError extends Error {
  constructor(
    readonly transientDeliveries: number,
    readonly retryAfterMs?: number,
  ) {
    super(`${transientDeliveries} livraison(s) Web Push à réessayer.`);
    this.name = "WebPushRetryError";
  }
}

export function createWebPushBackoffStrategy(
  environment: WorkerEnvironment,
): BackoffStrategy {
  return (attemptsMade, type, error) => {
    if (type !== WEB_PUSH_BACKOFF_TYPE) {
      throw new Error(`Stratégie de backoff inconnue : ${type ?? "absente"}.`);
    }
    const exponential =
      2 ** Math.max(0, attemptsMade - 1) * environment.WEB_PUSH_BACKOFF_BASE_MS;
    const retryAfter =
      error instanceof WebPushRetryError ? (error.retryAfterMs ?? 0) : 0;
    return Math.max(exponential, retryAfter);
  };
}

export function pushDeliveryJobOptions(
  notificationId: string,
  environment: WorkerEnvironment,
): JobsOptions {
  return {
    attempts: environment.WEB_PUSH_MAX_ATTEMPTS,
    backoff: {
      type: WEB_PUSH_BACKOFF_TYPE,
      delay: environment.WEB_PUSH_BACKOFF_BASE_MS,
    },
    jobId: `${PUSH_DELIVERY_JOB_NAME}-${notificationId}`,
    removeOnComplete: { age: 3_600, count: 5_000 },
    removeOnFail: { age: 604_800, count: 5_000 },
  };
}

export function createPushDeliveryQueue(connection: Redis) {
  return new Queue<PushDeliveryJob>(PUSH_DELIVERY_QUEUE, { connection });
}

export function createPushDispatchQueue(connection: Redis) {
  return new Queue<Record<string, never>>(PUSH_DISPATCH_QUEUE, { connection });
}

export class BullMqPushDeliveryQueue {
  constructor(
    private readonly queue: Pick<
      ReturnType<typeof createPushDeliveryQueue>,
      "add" | "getJob"
    >,
    private readonly environment: WorkerEnvironment,
  ) {}

  async enqueue(notificationId: string): Promise<string> {
    const jobId = `${PUSH_DELIVERY_JOB_NAME}-${notificationId}`;
    const existing = await this.queue.getJob(jobId);
    if (existing) {
      if ((await existing.getState()) === "failed") await existing.retry();
      return String(existing.id);
    }
    const job = await this.queue.add(
      PUSH_DELIVERY_JOB_NAME,
      { notificationId },
      pushDeliveryJobOptions(notificationId, this.environment),
    );
    return String(job.id);
  }
}
