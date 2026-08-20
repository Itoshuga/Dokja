import type {
  CatalogSeriesProvider,
  ProviderPage,
  ProviderSeriesSearch,
  ProviderSeriesSearchResult,
} from "../contracts/series-provider.js";
import type { MangaUpdatesClient } from "./mangaupdates.client.js";
import { mangaUpdatesMetadata } from "./metadata.js";
import type { MangaUpdatesNormalizer } from "./mangaupdates.normalizer.js";
import type { MangaUpdatesReleaseNormalizer } from "./mangaupdates.release-normalizer.js";

export class MangaUpdatesProvider implements CatalogSeriesProvider {
  readonly metadata = mangaUpdatesMetadata;

  constructor(
    private readonly client: MangaUpdatesClient,
    private readonly normalizer: MangaUpdatesNormalizer,
    private readonly releaseNormalizer: MangaUpdatesReleaseNormalizer,
  ) {}

  async searchSeries(
    input: ProviderSeriesSearch,
  ): Promise<ProviderPage<ProviderSeriesSearchResult>> {
    const page = await this.client.searchSeries(input);

    return {
      items: page.items.map((item) =>
        this.normalizer.normalizeSearchSeries(item),
      ),
      pagination: page.pagination,
    };
  }

  async fetchCanonicalSeries(externalId: string) {
    const dto = await this.client.getSeries(externalId);
    return this.normalizer.normalizeSeries(dto);
  }

  async fetchReleaseCandidates(externalId: string) {
    const batch = await this.client.getSeriesReleases(externalId);
    return {
      items: batch.items.map((item) =>
        this.releaseNormalizer.normalizeRelease(item),
      ),
      pagination: batch.pagination,
    };
  }
}
