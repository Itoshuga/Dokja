import type { Provider } from "@dokja/domain";

export class CatalogPersistenceUnavailableError extends Error {
  constructor(
    message = "DATABASE_URL est requise pour accéder au catalogue.",
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "CatalogPersistenceUnavailableError";
  }
}

export class CatalogSeriesNotFoundError extends Error {
  constructor(seriesId: string) {
    super(`La série ${seriesId} n'existe pas.`);
    this.name = "CatalogSeriesNotFoundError";
  }
}

export class CatalogSeriesSourceMissingError extends Error {
  constructor(seriesId: string, provider: Provider) {
    super(`La série ${seriesId} n'a aucune source ${provider}.`);
    this.name = "CatalogSeriesSourceMissingError";
  }
}
