import { ChapterResolver } from "@dokja/domain";
import type { Provider } from "@dokja/domain";
import type { ProviderRegistry } from "@dokja/providers";

import type { ChapterSyncPersistence, Clock } from "./contracts.js";
import { systemClock } from "./contracts.js";
import type { SyncFreshnessPolicy } from "./freshness-policy.js";

const MAX_UNRESOLVED_DETAILS = 20;

export class SyncSeriesChaptersService {
  constructor(
    private readonly registry: ProviderRegistry,
    private readonly persistence: ChapterSyncPersistence,
    private readonly freshnessPolicy: SyncFreshnessPolicy,
    private readonly resolver = new ChapterResolver(),
    private readonly clock: Clock = systemClock,
    private readonly random: () => number = Math.random,
  ) {}

  async execute(seriesId: string) {
    const providerKey = "MANGA_UPDATES" satisfies Provider;
    const source = await this.persistence.loadSeriesSource(
      seriesId,
      providerKey,
    );
    const provider = this.registry.get(providerKey);
    const releases = await provider.fetchReleaseCandidates(source.externalId);
    const resolution = this.resolver.resolve(seriesId, releases.items);
    const syncedAt = this.clock.now();
    const tier = this.freshnessPolicy.classify(source.followerCount);
    const nextSyncAt = this.freshnessPolicy.nextSyncAt(
      tier,
      syncedAt,
      this.random,
    );
    const persistence = await this.persistence.persistResolvedChapters(
      seriesId,
      providerKey,
      resolution.chapters,
      { nextSyncAt, syncedAt, tier },
    );

    return {
      seriesId,
      provider: providerKey,
      receivedReleases: resolution.receivedReleaseCount,
      resolvedReleases: resolution.resolvedReleaseCount,
      unresolvedReleases: resolution.unresolved.length,
      duplicateReleases: resolution.duplicateReleaseCount,
      chaptersDetected: resolution.chapters.length,
      ...persistence,
      syncedAt,
      nextSyncAt,
      syncTier: tier,
      providerPagination: releases.pagination,
      unresolvedDetails: resolution.unresolved
        .slice(0, MAX_UNRESOLVED_DETAILS)
        .map(({ externalId, chapterLabel, reason }) => ({
          externalId,
          chapterLabel,
          reason,
        })),
      unresolvedDetailsTruncated:
        resolution.unresolved.length > MAX_UNRESOLVED_DETAILS,
    };
  }
}
