import type { Provider } from "@dokja/domain";

import type { Clock } from "../catalog/contracts.js";
import { systemClock } from "../catalog/contracts.js";
import type { SeriesRefreshRequestService } from "./refresh-series.js";

export interface DueSeriesReader {
  findDueSeries(
    provider: Provider,
    now: Date,
    limit: number,
  ): Promise<readonly string[]>;
}

export type SchedulerCycleResult = Readonly<{
  due: number;
  enqueued: number;
  duplicates: number;
}>;

export class CatalogSyncScheduler {
  constructor(
    private readonly dueSeriesReader: DueSeriesReader,
    private readonly refreshRequests: SeriesRefreshRequestService,
    private readonly batchSize: number,
    private readonly clock: Clock = systemClock,
  ) {
    if (!Number.isInteger(batchSize) || batchSize < 1) {
      throw new TypeError("La taille du batch scheduler doit être positive.");
    }
  }

  async runCycle(): Promise<SchedulerCycleResult> {
    const dueSeries = await this.dueSeriesReader.findDueSeries(
      "MANGA_UPDATES",
      this.clock.now(),
      this.batchSize,
    );
    let enqueued = 0;

    for (const seriesId of dueSeries) {
      const result = await this.refreshRequests.requestSeriesRefresh(seriesId);
      if (result.enqueued) enqueued += 1;
    }

    return {
      due: dueSeries.length,
      enqueued,
      duplicates: dueSeries.length - enqueued,
    };
  }
}
