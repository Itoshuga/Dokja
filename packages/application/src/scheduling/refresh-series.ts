import { z } from "zod";

export const REFRESH_SERIES_JOB_NAME = "refresh-series" as const;

export const refreshSeriesJobSchema = z.object({ seriesId: z.uuid() }).strict();

export type RefreshSeriesJob = z.infer<typeof refreshSeriesJobSchema>;

export type RefreshEnqueueResult = Readonly<{
  enqueued: boolean;
  jobId: string;
  deduplicationId: string;
}>;

export interface SeriesRefreshQueue {
  enqueue(data: RefreshSeriesJob): Promise<RefreshEnqueueResult>;
}

export class SeriesRefreshRequestService {
  constructor(private readonly queue: SeriesRefreshQueue) {}

  requestSeriesRefresh(seriesId: string): Promise<RefreshEnqueueResult> {
    const data = refreshSeriesJobSchema.parse({ seriesId });
    return this.queue.enqueue(data);
  }
}
