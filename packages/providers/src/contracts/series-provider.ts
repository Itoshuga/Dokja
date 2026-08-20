import type {
  CanonicalReleaseCandidate,
  CanonicalSeriesImport,
  Provider,
  SeriesType,
} from "@dokja/domain";

import type { ProviderMetadata } from "./provider-metadata.js";

export type ProviderSeriesSearch = Readonly<{
  query: string;
  page?: number;
  limit?: number;
}>;

export type ProviderPage<TItem> = Readonly<{
  items: readonly TItem[];
  pagination: Readonly<{
    page: number;
    perPage: number;
    totalItems: number;
    totalPages: number;
  }>;
}>;

export type ProviderReleaseBatch<TItem> = Readonly<{
  items: readonly TItem[];
  pagination: Readonly<{
    pagesFetched: number;
    perPage: number;
    totalItems: number;
    totalPages: number;
    truncated: boolean;
  }>;
}>;

export type ProviderSeriesSearchResult = Readonly<{
  provider: Provider;
  externalId: string;
  title: string;
  matchedTitle?: string | null;
  description?: string | null;
  type: SeriesType;
  publicationYear?: number | null;
  coverUrl?: string | null;
  externalUrl?: string | null;
}>;

export interface SeriesProvider<TSearchDto, TSeriesDto> {
  readonly metadata: ProviderMetadata;

  searchSeries(input: ProviderSeriesSearch): Promise<ProviderPage<TSearchDto>>;
  getSeries(externalId: string): Promise<TSeriesDto>;
}

export interface ReleaseProvider<TReleaseDto> {
  getSeriesReleases(
    externalId: string,
  ): Promise<ProviderReleaseBatch<TReleaseDto>>;
}

export interface ReleaseNormalizer<TReleaseDto> {
  normalizeRelease(dto: TReleaseDto): CanonicalReleaseCandidate;
}

export interface SeriesNormalizer<TSearchDto, TSeriesDto> {
  normalizeSearchSeries(dto: TSearchDto): ProviderSeriesSearchResult;
  normalizeSeries(dto: TSeriesDto): CanonicalSeriesImport;
}

export interface CatalogSeriesProvider {
  readonly metadata: ProviderMetadata;

  searchSeries(
    input: ProviderSeriesSearch,
  ): Promise<ProviderPage<ProviderSeriesSearchResult>>;
  fetchCanonicalSeries(externalId: string): Promise<CanonicalSeriesImport>;
  fetchReleaseCandidates(
    externalId: string,
  ): Promise<ProviderReleaseBatch<CanonicalReleaseCandidate>>;
}
