import type { Provider, ResolvedChapter } from "@dokja/domain";

import type { SyncTier } from "./freshness-policy.js";

export type SeriesSourceForSync = Readonly<{
  seriesId: string;
  provider: Provider;
  externalId: string;
  followerCount: number;
}>;

export type SuccessfulSyncMetadata = Readonly<{
  syncedAt: Date;
  nextSyncAt: Date;
  tier: SyncTier;
}>;

export type ChapterSyncPersistenceResult = Readonly<{
  chaptersCreated: number;
  chaptersExisting: number;
  createdChapterIds: readonly string[];
  discoveryEventId: string | null;
  releasesCreated: number;
  releasesExisting: number;
  syncMode: "INITIAL_BACKFILL" | "INCREMENTAL_SYNC";
}>;

export interface ChapterSyncPersistence {
  loadSeriesSource(
    seriesId: string,
    provider: Provider,
  ): Promise<SeriesSourceForSync>;
  persistResolvedChapters(
    seriesId: string,
    provider: Provider,
    chapters: readonly ResolvedChapter[],
    metadata: SuccessfulSyncMetadata,
  ): Promise<ChapterSyncPersistenceResult>;
}

export type Clock = Readonly<{ now: () => Date }>;

export const systemClock: Clock = { now: () => new Date() };
