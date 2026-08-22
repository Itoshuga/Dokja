import type { CanonicalSeriesImport } from "@dokja/domain";
import { ProviderRegistry, ProviderUnavailableError } from "@dokja/providers";
import type { CatalogSeriesProvider } from "@dokja/providers";
import {
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";

import type {
  CatalogImportResult,
  CatalogPersistence,
} from "./catalog.contracts";
import { CatalogService } from "./catalog.service";
import { CatalogPersistenceUnavailableError } from "@dokja/application";

const canonicalImport: CanonicalSeriesImport = {
  series: {
    slug: "solo-leveling-mu-11398765432",
    title: "Solo Leveling",
    type: "MANHWA",
    status: "COMPLETED",
  },
  source: {
    provider: "MANGA_UPDATES",
    externalId: "11398765432",
  },
};

class MemoryCatalogPersistence implements CatalogPersistence {
  private result?: CatalogImportResult;

  async listLandingCovers() {
    await Promise.resolve();
    return [
      {
        id: "00000000-0000-4000-8000-000000000010",
        slug: "solo-leveling",
        title: "Solo Leveling",
        coverUrl: "https://cdn.mangaupdates.com/image/solo.jpg",
      },
    ];
  }

  async importCanonicalSeries(
    input: CanonicalSeriesImport,
  ): Promise<CatalogImportResult> {
    await Promise.resolve();

    if (this.result) return { ...this.result, created: false };

    this.result = {
      created: true,
      series: {
        id: "00000000-0000-4000-8000-000000000001",
        slug: input.series.slug,
        title: input.series.title,
        type: input.series.type,
        status: input.series.status,
      },
      source: {
        provider: input.source.provider,
        externalId: input.source.externalId,
      },
    };

    return this.result;
  }
}

function createProvider(): jest.Mocked<CatalogSeriesProvider> {
  return {
    metadata: { key: "MANGA_UPDATES", displayName: "MangaUpdates" },
    searchSeries: jest.fn().mockResolvedValue({
      items: [
        {
          provider: "MANGA_UPDATES",
          externalId: "11398765432",
          title: "Solo Leveling",
          type: "MANHWA",
        },
      ],
      pagination: { page: 1, perPage: 25, totalItems: 1, totalPages: 1 },
    }),
    fetchCanonicalSeries: jest.fn().mockResolvedValue(canonicalImport),
    fetchReleaseCandidates: jest.fn().mockResolvedValue({
      items: [],
      pagination: {
        pagesFetched: 1,
        perPage: 100,
        totalItems: 0,
        totalPages: 0,
        truncated: false,
      },
    }),
  };
}

describe("CatalogService", () => {
  it("returns landing covers from PostgreSQL without calling a provider", async () => {
    const provider = createProvider();
    const service = new CatalogService(
      new ProviderRegistry([provider]),
      new MemoryCatalogPersistence(),
    );

    const result = await service.listLandingCovers({ limit: 38 });

    expect(result.data[0]?.slug).toBe("solo-leveling");
    expect(provider.searchSeries).not.toHaveBeenCalled();
    expect(provider.fetchCanonicalSeries).not.toHaveBeenCalled();
  });

  it("returns temporary normalized search results without persistence", async () => {
    const provider = createProvider();
    const persistence = new MemoryCatalogPersistence();
    const persistenceSpy = jest.spyOn(persistence, "importCanonicalSeries");
    const service = new CatalogService(
      new ProviderRegistry([provider]),
      persistence,
    );

    const result = await service.searchSeries({
      q: "Solo Leveling",
      page: 1,
      limit: 25,
    });

    expect(result.data[0]?.externalId).toBe("11398765432");
    expect(provider.searchSeries).toHaveBeenCalledWith({
      query: "Solo Leveling",
      page: 1,
      limit: 25,
    });
    expect(persistenceSpy).not.toHaveBeenCalled();
  });

  it("imports once and returns the same series on a repeated request", async () => {
    const provider = createProvider();
    const service = new CatalogService(
      new ProviderRegistry([provider]),
      new MemoryCatalogPersistence(),
    );
    const input = {
      provider: "MANGA_UPDATES" as const,
      externalId: "11398765432",
    };

    const first = await service.importSeries(input);
    const repeated = await service.importSeries(input);

    expect(first.data.created).toBe(true);
    expect(repeated.data.created).toBe(false);
    expect(repeated.data.series.id).toBe(first.data.series.id);
  });

  it("concurrent imports converge through the persistence boundary", async () => {
    const provider = createProvider();
    const service = new CatalogService(
      new ProviderRegistry([provider]),
      new MemoryCatalogPersistence(),
    );
    const input = {
      provider: "MANGA_UPDATES" as const,
      externalId: "11398765432",
    };

    const results = await Promise.all([
      service.importSeries(input),
      service.importSeries(input),
    ]);

    expect(results.map((result) => result.data.created).sort()).toEqual([
      false,
      true,
    ]);
    expect(results[0]?.data.series.id).toBe(results[1]?.data.series.id);
  });

  it("maps provider outages to a clean 503 error", async () => {
    const provider = createProvider();
    provider.fetchCanonicalSeries.mockRejectedValue(
      new ProviderUnavailableError("MangaUpdates est indisponible."),
    );
    const service = new CatalogService(
      new ProviderRegistry([provider]),
      new MemoryCatalogPersistence(),
    );

    await expect(
      service.importSeries({
        provider: "MANGA_UPDATES",
        externalId: "11398765432",
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("rejects canonical providers that are not configured yet", async () => {
    const service = new CatalogService(
      new ProviderRegistry([createProvider()]),
      new MemoryCatalogPersistence(),
    );

    await expect(
      service.importSeries({ provider: "MANGADEX", externalId: "123" }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("maps an unavailable or unmigrated database to a clean 503 error", async () => {
    const persistence: CatalogPersistence = {
      listLandingCovers: jest.fn().mockResolvedValue([]),
      importCanonicalSeries: jest
        .fn()
        .mockRejectedValue(
          new CatalogPersistenceUnavailableError(
            "La base catalogue n'est pas migrée.",
          ),
        ),
    };
    const service = new CatalogService(
      new ProviderRegistry([createProvider()]),
      persistence,
    );

    await expect(
      service.importSeries({
        provider: "MANGA_UPDATES",
        externalId: "11398765432",
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
