import type { CreateNewChapterNotificationsService } from "@dokja/application";
import type { Job } from "bullmq";
import { UnrecoverableError } from "bullmq";
import { z } from "zod";

import type { WorkerLogger } from "../catalog-sync/processor.js";

const notificationJobSchema = z.object({ eventId: z.uuid() });

const consoleLogger: WorkerLogger = {
  info: (entry) => console.log(JSON.stringify(entry)),
  error: (entry) => console.error(JSON.stringify(entry)),
};

export function createNewChapterNotificationProcessor(
  service: Pick<CreateNewChapterNotificationsService, "execute">,
  logger: WorkerLogger = consoleLogger,
) {
  return async (job: Pick<Job, "data" | "id" | "name">) => {
    const parsed = notificationJobSchema.safeParse(job.data);
    if (!parsed.success) {
      throw new UnrecoverableError("Payload notification invalide.");
    }
    const result = await service.execute(parsed.data.eventId);
    logger.info({
      event: "new-chapter-notifications",
      eventId: parsed.data.eventId,
      job: job.name,
      jobId: job.id,
      eligibleUsers: result.eligibleUsers,
      created: result.notificationsCreated,
      pushDeliveriesCreated: result.pushDeliveriesCreated,
      alreadyProcessed: result.alreadyProcessed,
      status: "success",
    });
    return result;
  };
}
