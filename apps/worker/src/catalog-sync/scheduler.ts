import type { CatalogSyncScheduler } from "@dokja/application";
import type { Job } from "bullmq";

import type { CatalogSchedulerResult } from "./queue.js";

export function createSchedulerProcessor(
  scheduler: CatalogSyncScheduler,
  log: (entry: Readonly<Record<string, unknown>>) => void = (entry) =>
    console.log(JSON.stringify(entry)),
) {
  return async (
    job: Pick<Job, "id" | "name">,
  ): Promise<CatalogSchedulerResult> => {
    const result = await scheduler.runCycle();
    log({ job: job.name, jobId: job.id, status: "success", ...result });
    return result;
  };
}
