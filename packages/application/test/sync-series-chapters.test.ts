import assert from "node:assert/strict";
import test from "node:test";

import type {
  ChapterSyncPersistence,
  ChapterSyncPersistenceResult,
  SuccessfulSyncMetadata,
} from "../src/index.js";
import {
  SyncFreshnessPolicy,
  SyncSeriesChaptersService,
} from "../src/index.js";
import type {
  CanonicalReleaseCandidate,
  Provider,
  ResolvedChapter,
} from "@dokja/domain";
import type { CatalogSeriesProvider } from "@dokja/providers";
import { ProviderRegistry } from "@dokja/providers";

const seriesId = "00000000-0000-4000-8000-000000000001";

function releases(max: number): CanonicalReleaseCandidate[] {
  return Array.from({ length: max }, (_, index) => ({
    provider: "MANGA_UPDATES" as const,
    externalId: String(index + 1),
    chapterLabel: String(index + 1),
    volumeLabel: "1",
    releasedOn: "2026-08-20",
    groups: [],
  }));
}

class MemoryPersistence implements ChapterSyncPersistence {
  private readonly chapterKeys = new Set<string>();
  private readonly releaseKeys = new Set<string>();
  metadata: SuccessfulSyncMetadata | null = null;

  loadSeriesSource(_seriesId: string, provider: Provider) {
    return Promise.resolve({
      seriesId,
      provider,
      externalId: "15180124327",
      followerCount: 100,
    });
  }

  async persistResolvedChapters(
    _seriesId: string,
    _provider: Provider,
    chapters: readonly ResolvedChapter[],
    metadata: SuccessfulSyncMetadata,
  ): Promise<ChapterSyncPersistenceResult> {
    this.metadata = metadata;
    const result = {
      chaptersCreated: 0,
      chaptersExisting: 0,
      releasesCreated: 0,
      releasesExisting: 0,
    };
    for (const resolved of chapters) {
      const chapterKey = resolved.chapter.numberLabel;
      if (this.chapterKeys.has(chapterKey)) result.chaptersExisting += 1;
      else {
        this.chapterKeys.add(chapterKey);
        result.chaptersCreated += 1;
      }
      for (const candidate of resolved.releases) {
        if (this.releaseKeys.has(candidate.externalId))
          result.releasesExisting += 1;
        else {
          this.releaseKeys.add(candidate.externalId);
          result.releasesCreated += 1;
        }
      }
    }
    return result;
  }
}

test("the shared service detects chapter 22 once and schedules the HOT refresh", async () => {
  let candidates = releases(21);
  const provider: CatalogSeriesProvider = {
    metadata: { key: "MANGA_UPDATES", displayName: "MangaUpdates" },
    searchSeries: () => Promise.reject(new Error("not used")),
    fetchCanonicalSeries: () => Promise.reject(new Error("not used")),
    fetchReleaseCandidates: () =>
      Promise.resolve({
        items: candidates,
        pagination: {
          pagesFetched: 1,
          perPage: 100,
          totalItems: candidates.length,
          totalPages: 1,
          truncated: false,
        },
      }),
  };
  const persistence = new MemoryPersistence();
  const now = new Date("2026-08-20T12:00:00.000Z");
  const service = new SyncSeriesChaptersService(
    new ProviderRegistry([provider]),
    persistence,
    new SyncFreshnessPolicy(),
    undefined,
    { now: () => now },
    () => 0.5,
  );

  const first = await service.execute(seriesId);
  candidates = releases(22);
  const second = await service.execute(seriesId);
  const repeated = await service.execute(seriesId);

  assert.equal(first.chaptersCreated, 21);
  assert.equal(second.chaptersCreated, 1);
  assert.equal(second.releasesCreated, 1);
  assert.equal(repeated.chaptersCreated, 0);
  assert.equal(repeated.chaptersExisting, 22);
  assert.equal(second.syncTier, "HOT");
  assert.equal(second.nextSyncAt.toISOString(), "2026-08-20T12:15:00.000Z");
  assert.equal(persistence.metadata?.syncedAt, now);
});
