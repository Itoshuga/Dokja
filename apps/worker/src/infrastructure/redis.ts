import { Redis } from "ioredis";

import { workerEnv } from "../config/env.js";

export function createRedisConnection(label = "redis"): Redis {
  const connection = new Redis(workerEnv.REDIS_URL, {
    enableReadyCheck: true,
    maxRetriesPerRequest: null,
  });
  connection.on("error", (error) => {
    console.error(
      JSON.stringify({
        process: label,
        status: "connection-error",
        error: error.name,
        code: "code" in error ? error.code : undefined,
      }),
    );
  });
  return connection;
}
