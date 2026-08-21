import {
  CatalogSeriesNotFoundError,
  CatalogSeriesSourceMissingError,
  SyncFreshnessPolicy,
  SyncSeriesChaptersService as ApplicationSyncSeriesChaptersService,
} from "@dokja/application";
import type {
  ChapterSyncPersistence,
  ChapterSyncPersistenceResult,
} from "@dokja/application";
import type {
  CanonicalReleaseCandidate,
  Provider,
  ResolvedChapter,
} from "@dokja/domain";
import { ProviderRegistry, ProviderUnavailableError } from "@dokja/providers";
import type { CatalogSeriesProvider } from "@dokja/providers";
import {
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";

import { SyncSeriesChaptersService } from "./sync-series-chapters.service";

const seriesId = "00000000-0000-4000-8000-000000000001";

function release(chapter: number, suffix = ""): CanonicalReleaseCandidate {
  return {
    provider: "MANGA_UPDATES",
    externalId: `${chapter}${suffix}`,
    chapterLabel: String(chapter),
    volumeLabel: "1",
    releasedOn: `2026-08-${String((chapter % 20) + 1).padStart(2, "0")}`,
    groups: [{ name: `Group ${suffix || "A"}` }],
  };
}

function releaseRange(max: number): CanonicalReleaseCandidate[] {
  return Array.from({ length: max }, (_, index) => release(index + 1));
}

class MemoryChapterSyncPersistence implements ChapterSyncPersistence {
  sourceExternalId: string | null = "15180124327";
  seriesExists = true;
  private chapterKeys = new Set<string>();
  private releaseKeys = new Set<string>();
  private lock: Promise<void> = Promise.resolve();
  private hasSynced = false;

  async loadSeriesSource(_seriesId: string, provider: Provider) {
    await Promise.resolve();
    if (!this.seriesExists) throw new CatalogSeriesNotFoundError(seriesId);
    if (!this.sourceExternalId) {
      throw new CatalogSeriesSourceMissingError(seriesId, provider);
    }
    return {
      seriesId,
      provider,
      externalId: this.sourceExternalId,
      followerCount: 0,
    };
  }

  persistResolvedChapters(
    _seriesId: string,
    _provider: Provider,
    chapters: readonly ResolvedChapter[],
  ): Promise<ChapterSyncPersistenceResult> {
    const run = async () => {
      const syncMode = this.hasSynced
        ? ("INCREMENTAL_SYNC" as const)
        : ("INITIAL_BACKFILL" as const);
      const createdChapterIds: string[] = [];
      const result = {
        chaptersCreated: 0,
        chaptersExisting: 0,
        createdChapterIds,
        discoveryEventId: null as string | null,
        releasesCreated: 0,
        releasesExisting: 0,
        syncMode,
      };

      for (const resolved of chapters) {
        const chapterKey = `${resolved.chapter.numberLabel}:${resolved.chapter.volume ?? ""}:${resolved.chapter.variant ?? "main"}`;
        if (this.chapterKeys.has(chapterKey)) result.chaptersExisting += 1;
        else {
          this.chapterKeys.add(chapterKey);
          result.chaptersCreated += 1;
          createdChapterIds.push(`chapter-${resolved.chapter.numberLabel}`);
        }

        for (const candidate of resolved.releases) {
          const releaseKey = `${candidate.provider}:${candidate.externalId}`;
          if (this.releaseKeys.has(releaseKey)) result.releasesExisting += 1;
          else {
            this.releaseKeys.add(releaseKey);
            result.releasesCreated += 1;
          }
        }
      }

      if (syncMode === "INCREMENTAL_SYNC" && createdChapterIds.length > 0) {
        result.discoveryEventId = "00000000-0000-4000-8000-000000000099";
      }
      this.hasSynced = true;

      return result;
    };

    const result = this.lock.then(run, run);
    this.lock = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}

function createProvider(
  candidates: CanonicalReleaseCandidate[],
): jest.Mocked<CatalogSeriesProvider> {
  return {
    metadata: { key: "MANGA_UPDATES", displayName: "MangaUpdates" },
    searchSeries: jest.fn(),
    fetchCanonicalSeries: jest.fn(),
    fetchReleaseCandidates: jest.fn().mockImplementation(async () => ({
      items: candidates,
      pagination: {
        pagesFetched: 1,
        perPage: 100,
        totalItems: candidates.length,
        totalPages: candidates.length ? 1 : 0,
        truncated: false,
      },
    })),
  };
}

function createService(
  provider: CatalogSeriesProvider,
  persistence: ChapterSyncPersistence,
) {
  return new SyncSeriesChaptersService(
    new ApplicationSyncSeriesChaptersService(
      new ProviderRegistry([provider]),
      persistence,
      new SyncFreshnessPolicy(),
    ),
  );
}

describe("SyncSeriesChaptersService", () => {
  it("is idempotent across a first and repeated 22-chapter sync", async () => {
    const persistence = new MemoryChapterSyncPersistence();
    const service = createService(
      createProvider(releaseRange(22)),
      persistence,
    );

    const first = await service.execute(seriesId);
    const repeated = await service.execute(seriesId);

    expect(first.data.chaptersCreated).toBe(22);
    expect(first.data.releasesCreated).toBe(22);
    expect(repeated.data.chaptersCreated).toBe(0);
    expect(repeated.data.chaptersExisting).toBe(22);
    expect(repeated.data.releasesCreated).toBe(0);
    expect(repeated.data.releasesExisting).toBe(22);
  });

  it("adds only chapter 22 when the provider advances from 21 to 22", async () => {
    const persistence = new MemoryChapterSyncPersistence();
    const provider = createProvider(releaseRange(21));
    const service = createService(provider, persistence);
    await service.execute(seriesId);

    provider.fetchReleaseCandidates.mockResolvedValueOnce({
      items: releaseRange(22),
      pagination: {
        pagesFetched: 1,
        perPage: 100,
        totalItems: 22,
        totalPages: 1,
        truncated: false,
      },
    });
    const result = await service.execute(seriesId);

    expect(result.data.chaptersCreated).toBe(1);
    expect(result.data.chaptersExisting).toBe(21);
    expect(result.data.releasesCreated).toBe(1);
    expect(result.data.releasesExisting).toBe(21);
  });

  it("concurrent syncs converge through the persistence uniqueness boundary", async () => {
    const persistence = new MemoryChapterSyncPersistence();
    const service = createService(
      createProvider(releaseRange(22)),
      persistence,
    );

    const results = await Promise.all([
      service.execute(seriesId),
      service.execute(seriesId),
    ]);

    expect(results.map((result) => result.data.chaptersCreated).sort()).toEqual(
      [0, 22],
    );
    expect(
      results.reduce(
        (total, result) => total + result.data.chaptersExisting,
        0,
      ),
    ).toBe(22);
  });

  it("keeps multiple releases under one canonical chapter", async () => {
    const persistence = new MemoryChapterSyncPersistence();
    const service = createService(
      createProvider([release(12, "a"), release(12, "b")]),
      persistence,
    );

    const result = await service.execute(seriesId);

    expect(result.data.chaptersDetected).toBe(1);
    expect(result.data.chaptersCreated).toBe(1);
    expect(result.data.releasesCreated).toBe(2);
  });

  it("maps a missing series and missing MangaUpdates source distinctly", async () => {
    const provider = createProvider([]);
    const persistence = new MemoryChapterSyncPersistence();
    const service = createService(provider, persistence);

    persistence.seriesExists = false;
    await expect(service.execute(seriesId)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    persistence.seriesExists = true;
    persistence.sourceExternalId = null;
    await expect(service.execute(seriesId)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(provider.fetchReleaseCandidates).not.toHaveBeenCalled();
  });

  it("maps provider outages to the existing clean 503 contract", async () => {
    const provider = createProvider([]);
    provider.fetchReleaseCandidates.mockRejectedValue(
      new ProviderUnavailableError("MangaUpdates est indisponible."),
    );
    const service = createService(provider, new MemoryChapterSyncPersistence());

    await expect(service.execute(seriesId)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
