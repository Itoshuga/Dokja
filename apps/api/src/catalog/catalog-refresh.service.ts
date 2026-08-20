import { REFRESH_SERIES_JOB_NAME } from "@dokja/application";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { randomUUID } from "node:crypto";

import type { ApiEnvironment } from "../config/env";

@Injectable()
export class CatalogRefreshService implements OnModuleDestroy {
  private readonly logger = new Logger(CatalogRefreshService.name);
  private readonly redisUrl: string;
  private redis?: Redis;
  private queue?: Queue;

  constructor(
    @Inject(ConfigService) config: ConfigService<ApiEnvironment, true>,
  ) {
    this.redisUrl = config.get("REDIS_URL", { infer: true });
  }

  private getQueue() {
    if (this.queue) return this.queue;
    this.redis = new Redis(this.redisUrl, {
      enableOfflineQueue: false,
      lazyConnect: true,
      maxRetriesPerRequest: 1,
    });
    this.redis.on("error", () => undefined);
    this.queue = new Queue("catalog-sync", { connection: this.redis });
    this.queue.on("error", () => undefined);
    return this.queue;
  }

  requestInBackground(seriesId: string) {
    const deduplicationId = `${REFRESH_SERIES_JOB_NAME}-${seriesId}`;
    void this.getQueue()
      .add(
        REFRESH_SERIES_JOB_NAME,
        { seriesId },
        {
          attempts: 3,
          backoff: { type: "exponential", delay: 30_000 },
          deduplication: { id: deduplicationId },
          jobId: `${deduplicationId}-${randomUUID()}`,
          removeOnComplete: { age: 3_600, count: 1_000 },
          removeOnFail: { age: 86_400, count: 5_000 },
        },
      )
      .catch(() => {
        this.logger.warn(
          `operation=request-refresh seriesId=${seriesId} status=queue-unavailable`,
        );
      });
  }

  async onModuleDestroy() {
    await this.queue?.close().catch(() => undefined);
    this.redis?.disconnect();
  }
}
