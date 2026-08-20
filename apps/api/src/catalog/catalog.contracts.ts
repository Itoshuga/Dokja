import type {
  CanonicalSeriesImport,
  Provider,
  SeriesStatus,
  SeriesType,
} from "@dokja/domain";

export type CatalogImportResult = Readonly<{
  created: boolean;
  series: Readonly<{
    id: string;
    slug: string;
    title: string;
    type: SeriesType;
    status: SeriesStatus;
  }>;
  source: Readonly<{
    provider: Provider;
    externalId: string;
  }>;
}>;

export interface CatalogPersistence {
  importCanonicalSeries(
    input: CanonicalSeriesImport,
  ): Promise<CatalogImportResult>;
}

export const CATALOG_PERSISTENCE = Symbol("CATALOG_PERSISTENCE");
export const PROVIDER_REGISTRY = Symbol("PROVIDER_REGISTRY");
export const SYNC_APPLICATION_SERVICE = Symbol("SYNC_APPLICATION_SERVICE");
