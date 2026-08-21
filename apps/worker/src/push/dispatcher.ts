import type { PushRepository } from "@dokja/database";

import type { WorkerEnvironment } from "../config/env.js";
import type { WorkerLogger } from "../catalog-sync/processor.js";
import type { BullMqPushDeliveryQueue } from "./queue.js";

const consoleLogger: WorkerLogger = {
  info: (entry) => console.log(JSON.stringify(entry)),
  error: (entry) => console.error(JSON.stringify(entry)),
};

export function createPushDispatcherProcessor({
  repository,
  queue,
  environment,
  logger = consoleLogger,
}: Readonly<{
  repository: Pick<PushRepository, "listPendingNotificationIds">;
  queue: Pick<BullMqPushDeliveryQueue, "enqueue">;
  environment: WorkerEnvironment;
  logger?: WorkerLogger;
}>) {
  return async () => {
    const notificationIds = await repository.listPendingNotificationIds(
      environment.WEB_PUSH_DISPATCH_BATCH_SIZE,
    );
    for (const notificationId of notificationIds) {
      await queue.enqueue(notificationId);
    }
    logger.info({
      event: "web-push-dispatch",
      pendingNotifications: notificationIds.length,
      status: "success",
    });
    return { dispatched: notificationIds.length };
  };
}
