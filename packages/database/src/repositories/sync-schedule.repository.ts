import type { Provider } from "@dokja/domain";
import { and, asc, count, eq, lte, sql } from "drizzle-orm";

import type { Database } from "../client.js";
import { seriesSources } from "../schema/catalog.js";
import { libraryEntries } from "../schema/user-data.js";

export type SyncFailureMetadata = Readonly<{
  attemptedAt: Date;
  nextSyncAt: Date;
  error: string;
}>;

export class SyncScheduleRepository {
  constructor(private readonly db: Database) {}

  async findDueSeries(
    provider: Provider,
    now: Date,
    limit: number,
  ): Promise<readonly string[]> {
    const rows = await this.db
      .select({ seriesId: seriesSources.seriesId })
      .from(seriesSources)
      .where(
        and(
          eq(seriesSources.provider, provider),
          lte(seriesSources.nextSyncAt, now),
        ),
      )
      .orderBy(asc(seriesSources.nextSyncAt))
      .limit(limit);

    return rows.map(({ seriesId }) => seriesId);
  }

  async countFollowers(seriesId: string): Promise<number> {
    const [row] = await this.db
      .select({ value: count(libraryEntries.id) })
      .from(libraryEntries)
      .where(eq(libraryEntries.seriesId, seriesId));

    return row?.value ?? 0;
  }

  async markSyncAttempt(
    seriesId: string,
    provider: Provider,
    attemptedAt: Date,
  ): Promise<void> {
    await this.db
      .update(seriesSources)
      .set({ lastSyncAttemptAt: attemptedAt, updatedAt: attemptedAt })
      .where(
        and(
          eq(seriesSources.seriesId, seriesId),
          eq(seriesSources.provider, provider),
        ),
      );
  }

  async recordSyncFailure(
    seriesId: string,
    provider: Provider,
    metadata: SyncFailureMetadata,
  ): Promise<void> {
    await this.db
      .update(seriesSources)
      .set({
        consecutiveSyncFailures: sql`${seriesSources.consecutiveSyncFailures} + 1`,
        lastSyncAttemptAt: metadata.attemptedAt,
        lastSyncError: metadata.error.slice(0, 500),
        lastSyncStatus: "FAILED",
        nextSyncAt: metadata.nextSyncAt,
        updatedAt: metadata.attemptedAt,
      })
      .where(
        and(
          eq(seriesSources.seriesId, seriesId),
          eq(seriesSources.provider, provider),
        ),
      );
  }
}
