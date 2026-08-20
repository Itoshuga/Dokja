import { SeriesRefreshRequestService } from "@dokja/application";

import { workerEnv } from "./config/env.js";
import {
  BullMqSeriesRefreshQueue,
  createCatalogSyncQueue,
} from "./catalog-sync/queue.js";
import { createRedisConnection } from "./infrastructure/redis.js";

const seriesId = process.argv[2];
if (!seriesId) {
  throw new Error(
    "Usage : pnpm --filter @dokja/worker enqueue:series <seriesId>",
  );
}

const connection = createRedisConnection("redis-enqueue-series");
const queue = createCatalogSyncQueue(connection);

try {
  const result = await new SeriesRefreshRequestService(
    new BullMqSeriesRefreshQueue(queue, workerEnv),
  ).requestSeriesRefresh(seriesId);
  console.log(JSON.stringify(result));
} finally {
  await queue.close();
  await connection.quit();
}
