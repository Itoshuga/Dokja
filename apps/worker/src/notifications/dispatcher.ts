import type { Clock } from "@dokja/application";
import { systemClock } from "@dokja/application";
import type { OutboxRepository } from "@dokja/database";

import type { WorkerEnvironment } from "../config/env.js";
import type { WorkerLogger } from "../catalog-sync/processor.js";
import type { BullMqNotificationQueue } from "./queue.js";

const consoleLogger: WorkerLogger = {
  info: (entry) => console.log(JSON.stringify(entry)),
  error: (entry) => console.error(JSON.stringify(entry)),
};

export function createOutboxDispatcherProcessor({
  outbox,
  notificationQueue,
  environment,
  clock = systemClock,
  logger = consoleLogger,
}: Readonly<{
  outbox: Pick<OutboxRepository, "listPending" | "markDispatched">;
  notificationQueue: Pick<BullMqNotificationQueue, "enqueue">;
  environment: WorkerEnvironment;
  clock?: Clock;
  logger?: WorkerLogger;
}>) {
  return async () => {
    const eventIds = await outbox.listPending(
      environment.OUTBOX_DISPATCH_BATCH_SIZE,
    );
    for (const eventId of eventIds) {
      await notificationQueue.enqueue(eventId);
      await outbox.markDispatched(eventId, clock.now());
    }
    logger.info({
      event: "outbox-dispatch",
      pendingEvents: eventIds.length,
      status: "success",
    });
    return { dispatched: eventIds.length };
  };
}
