import type { Clock } from "@dokja/application";
import { systemClock } from "@dokja/application";
import type { PushDeliveryNotification, PushRepository } from "@dokja/database";
import type { Job } from "bullmq";
import { UnrecoverableError } from "bullmq";
import { z } from "zod";

import type { WorkerLogger } from "../catalog-sync/processor.js";
import type { WorkerEnvironment } from "../config/env.js";
import { WebPushRetryError } from "./queue.js";
import { classifyPushFailure, type WebPushSender } from "./web-push-gateway.js";

const pushDeliveryJobSchema = z.object({ notificationId: z.uuid() });

const consoleLogger: WorkerLogger = {
  info: (entry) => console.log(JSON.stringify(entry)),
  error: (entry) => console.error(JSON.stringify(entry)),
};

function pushPayload(notification: PushDeliveryNotification) {
  const labels = notification.chapters.map(({ numberLabel }) => numberLabel);
  const visibleLabels = labels.slice(0, 5);
  const chapter = notification.chapters[0];
  const url = `/series/${encodeURIComponent(notification.seriesSlug)}${
    chapter?.id ? `?chapter=${encodeURIComponent(chapter.id)}` : ""
  }`;
  const body =
    labels.length === 1
      ? `Le chapitre ${labels[0]} est disponible.`
      : `Les chapitres ${visibleLabels.join(", ")}${
          labels.length > visibleLabels.length
            ? ` et ${labels.length - visibleLabels.length} autre(s)`
            : ""
        } sont disponibles.`;
  return JSON.stringify({
    title: notification.seriesTitle.slice(0, 160),
    body,
    notificationId: notification.id,
    seriesId: notification.seriesId,
    url,
  });
}

async function forEachWithConcurrency<T>(
  items: readonly T[],
  concurrency: number,
  operation: (item: T) => Promise<void>,
) {
  let cursor = 0;
  const runners = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      while (cursor < items.length) {
        const item = items[cursor];
        cursor += 1;
        if (item) await operation(item);
      }
    },
  );
  await Promise.all(runners);
}

export function createWebPushProcessor({
  repository,
  sender,
  environment,
  clock = systemClock,
  logger = consoleLogger,
}: Readonly<{
  repository: Pick<
    PushRepository,
    | "deleteExpiredSubscription"
    | "loadPendingDelivery"
    | "markAccepted"
    | "markPendingSkipped"
    | "markPermanentFailure"
    | "markTransientFailure"
  >;
  sender: WebPushSender;
  environment: WorkerEnvironment;
  clock?: Clock;
  logger?: WorkerLogger;
}>) {
  return async (
    job: Pick<Job, "data" | "id" | "name"> & Partial<Pick<Job, "attemptsMade">>,
  ) => {
    const parsed = pushDeliveryJobSchema.safeParse(job.data);
    if (!parsed.success) {
      throw new UnrecoverableError("Payload Web Push invalide.");
    }
    const notification = await repository.loadPendingDelivery(
      parsed.data.notificationId,
    );
    if (!notification) {
      return { accepted: 0, expired: 0, failed: 0, skipped: 0 };
    }
    if (notification.readAt) {
      const skipped = await repository.markPendingSkipped(
        notification.id,
        clock.now(),
      );
      return { accepted: 0, expired: 0, failed: 0, skipped };
    }

    let accepted = 0;
    let expired = 0;
    let failed = 0;
    let transient = 0;
    let retryAfterMs = 0;
    const payload = pushPayload(notification);
    await forEachWithConcurrency(
      notification.deliveries,
      environment.WEB_PUSH_SEND_CONCURRENCY,
      async (delivery) => {
        try {
          await sender.send(
            {
              endpoint: delivery.subscription.endpoint,
              keys: {
                auth: delivery.subscription.auth,
                p256dh: delivery.subscription.p256dh,
              },
            },
            payload,
          );
          await repository.markAccepted(
            delivery.id,
            delivery.subscription.id,
            clock.now(),
          );
          accepted += 1;
        } catch (error) {
          const failure = classifyPushFailure(error);
          if (failure.kind === "EXPIRED") {
            await repository.deleteExpiredSubscription(
              delivery.subscription.id,
            );
            expired += 1;
          } else if (failure.kind === "PERMANENT") {
            await repository.markPermanentFailure(
              delivery.id,
              delivery.subscription.id,
              failure.code,
              clock.now(),
            );
            failed += 1;
          } else {
            const finalAttempt =
              (job.attemptsMade ?? 0) + 1 >= environment.WEB_PUSH_MAX_ATTEMPTS;
            if (finalAttempt) {
              await repository.markPermanentFailure(
                delivery.id,
                delivery.subscription.id,
                `${failure.code}_RETRIES_EXHAUSTED`,
                clock.now(),
              );
              failed += 1;
            } else {
              await repository.markTransientFailure(
                delivery.id,
                delivery.subscription.id,
                failure.code,
                clock.now(),
              );
              transient += 1;
              retryAfterMs = Math.max(retryAfterMs, failure.retryAfterMs ?? 0);
            }
          }
        }
      },
    );
    logger.info({
      event: "push-delivery",
      notificationId: notification.id,
      subscriptions: notification.deliveries.length,
      accepted,
      expired,
      failed,
      transient,
      status: transient > 0 ? "retry" : "success",
    });
    if (transient > 0) {
      throw new WebPushRetryError(
        transient,
        retryAfterMs > 0 ? retryAfterMs : undefined,
      );
    }
    return { accepted, expired, failed, skipped: 0 };
  };
}
