import type { JobsOptions } from "bullmq";
import { Queue } from "bullmq";
import type { Redis } from "ioredis";

import type { WorkerEnvironment } from "../config/env.js";

export const NOTIFICATION_QUEUE = "notifications";
export const NOTIFICATION_JOB_NAME = "new-chapters";
export const OUTBOX_DISPATCH_QUEUE = "notification-outbox-dispatch";
export const OUTBOX_DISPATCH_JOB_NAME = "dispatch-pending-events";
export const OUTBOX_DISPATCH_SCHEDULER_ID = "notification-outbox-global-scan";

export type NewChapterNotificationJob = Readonly<{ eventId: string }>;

export function notificationJobOptions(
  eventId: string,
  environment: WorkerEnvironment,
): JobsOptions {
  return {
    attempts: environment.NOTIFICATION_MAX_ATTEMPTS,
    backoff: {
      type: "exponential",
      delay: environment.NOTIFICATION_BACKOFF_BASE_MS,
    },
    jobId: `${NOTIFICATION_JOB_NAME}-${eventId}`,
    removeOnComplete: { age: 3_600, count: 5_000 },
    removeOnFail: { age: 604_800, count: 5_000 },
  };
}

export function createNotificationQueue(connection: Redis) {
  return new Queue<NewChapterNotificationJob>(NOTIFICATION_QUEUE, {
    connection,
  });
}

export function createOutboxDispatchQueue(connection: Redis) {
  return new Queue<Record<string, never>>(OUTBOX_DISPATCH_QUEUE, {
    connection,
  });
}

export class BullMqNotificationQueue {
  constructor(
    private readonly queue: Pick<
      ReturnType<typeof createNotificationQueue>,
      "add" | "getJob"
    >,
    private readonly environment: WorkerEnvironment,
  ) {}

  async enqueue(eventId: string): Promise<string> {
    const jobId = `${NOTIFICATION_JOB_NAME}-${eventId}`;
    const existing = await this.queue.getJob(jobId);
    if (existing) {
      if ((await existing.getState()) === "failed") await existing.retry();
      return String(existing.id);
    }

    const job = await this.queue.add(
      NOTIFICATION_JOB_NAME,
      { eventId },
      notificationJobOptions(eventId, this.environment),
    );
    return String(job.id);
  }
}
