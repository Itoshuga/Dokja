import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { getDatabaseEnvironment } from "./env.js";
import { schema } from "./schema/index.js";

export function createDatabase(databaseUrl?: string) {
  const url = databaseUrl ?? getDatabaseEnvironment().DATABASE_URL;
  const client = postgres(url, { prepare: false });
  const db = drizzle(client, { schema });

  return {
    client,
    close: () => client.end(),
    db,
  };
}

export type Database = ReturnType<typeof createDatabase>["db"];
