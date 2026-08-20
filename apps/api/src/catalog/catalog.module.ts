import {
  createSyncFreshnessConfig,
  SyncFreshnessPolicy,
  SyncSeriesChaptersService as ApplicationSyncSeriesChaptersService,
} from "@dokja/application";
import {
  MangaUpdatesClient,
  MangaUpdatesNormalizer,
  MangaUpdatesProvider,
  MangaUpdatesReleaseNormalizer,
  ProviderRegistry,
} from "@dokja/providers";
import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { ApiEnvironment } from "../config/env";
import {
  CATALOG_PERSISTENCE,
  PROVIDER_REGISTRY,
  SYNC_APPLICATION_SERVICE,
} from "./catalog.contracts";
import { CatalogController } from "./catalog.controller";
import { CatalogRefreshService } from "./catalog-refresh.service";
import { CatalogService } from "./catalog.service";
import { DatabaseCatalogPersistence } from "./database-catalog.persistence";
import { SyncSeriesChaptersService } from "./sync-series-chapters.service";

@Module({
  controllers: [CatalogController],
  providers: [
    DatabaseCatalogPersistence,
    CatalogService,
    CatalogRefreshService,
    SyncSeriesChaptersService,
    {
      provide: CATALOG_PERSISTENCE,
      useExisting: DatabaseCatalogPersistence,
    },
    {
      provide: PROVIDER_REGISTRY,
      inject: [ConfigService],
      useFactory: (config: ConfigService<ApiEnvironment, true>) => {
        const client = new MangaUpdatesClient({
          baseUrl: config.get("MANGAUPDATES_API_BASE_URL", { infer: true }),
          timeoutMs: config.get("MANGAUPDATES_API_TIMEOUT_MS", { infer: true }),
          releaseMaxPages: config.get("MANGAUPDATES_RELEASE_MAX_PAGES", {
            infer: true,
          }),
          releasePageDelayMs: config.get("MANGAUPDATES_RELEASE_PAGE_DELAY_MS", {
            infer: true,
          }),
        });
        const provider = new MangaUpdatesProvider(
          client,
          new MangaUpdatesNormalizer(),
          new MangaUpdatesReleaseNormalizer(),
        );

        return new ProviderRegistry([provider]);
      },
    },
    {
      provide: SYNC_APPLICATION_SERVICE,
      inject: [PROVIDER_REGISTRY, DatabaseCatalogPersistence, ConfigService],
      useFactory: (
        registry: ProviderRegistry,
        persistence: DatabaseCatalogPersistence,
        config: ConfigService<ApiEnvironment, true>,
      ) =>
        new ApplicationSyncSeriesChaptersService(
          registry,
          persistence,
          new SyncFreshnessPolicy(
            createSyncFreshnessConfig({
              hotFollowers: config.get("SYNC_HOT_FOLLOWERS", { infer: true }),
              warmFollowers: config.get("SYNC_WARM_FOLLOWERS", {
                infer: true,
              }),
              coldFollowers: config.get("SYNC_COLD_FOLLOWERS", {
                infer: true,
              }),
              hotIntervalMinutes: config.get("SYNC_HOT_INTERVAL_MINUTES", {
                infer: true,
              }),
              warmIntervalMinutes: config.get("SYNC_WARM_INTERVAL_MINUTES", {
                infer: true,
              }),
              coldIntervalMinutes: config.get("SYNC_COLD_INTERVAL_MINUTES", {
                infer: true,
              }),
              dormantIntervalMinutes: config.get(
                "SYNC_DORMANT_INTERVAL_MINUTES",
                { infer: true },
              ),
              jitterPercent: config.get("SYNC_SCHEDULE_JITTER_PERCENT", {
                infer: true,
              }),
            }),
          ),
        ),
    },
  ],
  exports: [CatalogRefreshService],
})
export class CatalogModule {}
