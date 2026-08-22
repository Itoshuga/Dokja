import { CatalogPersistenceUnavailableError } from "@dokja/application";
import type { Provider } from "@dokja/domain";
import type { ProviderRegistry } from "@dokja/providers";
import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";

import { CATALOG_PERSISTENCE, PROVIDER_REGISTRY } from "./catalog.contracts";
import type { CatalogPersistence } from "./catalog.contracts";
import { rethrowCatalogError } from "./catalog-error.mapper";
import type { ImportSeriesBody, SearchSeriesQuery } from "./catalog.schemas";
import type { LandingCoversQuery } from "./catalog.schemas";
import { CatalogRefreshService } from "./catalog-refresh.service";

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);

  constructor(
    @Inject(PROVIDER_REGISTRY)
    private readonly registry: ProviderRegistry,
    @Inject(CATALOG_PERSISTENCE)
    private readonly persistence: CatalogPersistence,
    @Inject(CatalogRefreshService)
    private readonly refresh?: CatalogRefreshService,
  ) {}

  async listLandingCovers(input: LandingCoversQuery) {
    try {
      return { data: await this.persistence.listLandingCovers(input.limit) };
    } catch (error) {
      if (error instanceof CatalogPersistenceUnavailableError) {
        this.logger.warn(
          "operation=landing-covers failure=PERSISTENCE_UNAVAILABLE",
        );
        throw new ServiceUnavailableException({
          code: "PERSISTENCE_UNAVAILABLE",
          message: error.message,
        });
      }
      throw error;
    }
  }

  async searchSeries(input: SearchSeriesQuery) {
    const providerKey = "MANGA_UPDATES" satisfies Provider;
    this.logger.log(`provider=${providerKey} operation=search start`);

    try {
      const provider = this.registry.get(providerKey);
      const result = await provider.searchSeries({
        query: input.q,
        page: input.page,
        limit: input.limit,
      });

      this.logger.log(
        `provider=${providerKey} operation=search success count=${result.items.length}`,
      );
      return { data: result.items, pagination: result.pagination };
    } catch (error) {
      rethrowCatalogError(error, this.logger, providerKey, "search");
    }
  }

  async importSeries(input: ImportSeriesBody) {
    this.logger.log(
      `provider=${input.provider} operation=import externalId=${input.externalId} start`,
    );

    try {
      const provider = this.registry.get(input.provider);
      const canonicalImport = await provider.fetchCanonicalSeries(
        input.externalId,
      );
      const result =
        await this.persistence.importCanonicalSeries(canonicalImport);
      this.refresh?.requestInBackground(result.series.id);

      this.logger.log(
        `provider=${input.provider} operation=import externalId=${input.externalId} success created=${result.created}`,
      );
      return { data: result };
    } catch (error) {
      rethrowCatalogError(error, this.logger, input.provider, "import");
    }
  }
}
