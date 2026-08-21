import type { SyncSeriesChaptersService as ApplicationSyncSeriesChaptersService } from "@dokja/application";
import type { Provider } from "@dokja/domain";
import { Inject, Injectable, Logger } from "@nestjs/common";

import { SYNC_APPLICATION_SERVICE } from "./catalog.contracts";
import { rethrowCatalogError } from "./catalog-error.mapper";

@Injectable()
export class SyncSeriesChaptersService {
  private readonly logger = new Logger(SyncSeriesChaptersService.name);

  constructor(
    @Inject(SYNC_APPLICATION_SERVICE)
    private readonly applicationService: ApplicationSyncSeriesChaptersService,
  ) {}

  async execute(seriesId: string) {
    const providerKey = "MANGA_UPDATES" satisfies Provider;
    this.logger.log(
      `operation=sync-series-chapters seriesId=${seriesId} provider=${providerKey} start`,
    );

    try {
      const result = await this.applicationService.execute(seriesId);

      this.logger.log(
        `operation=sync-series-chapters seriesId=${seriesId} provider=${providerKey} success received=${result.receivedReleases} resolved=${result.resolvedReleases} unresolved=${result.unresolvedReleases} chaptersCreated=${result.chaptersCreated} releasesCreated=${result.releasesCreated}`,
      );
      const { discoveryEventId, ...response } = result;
      void discoveryEventId;
      return { data: response };
    } catch (error) {
      rethrowCatalogError(
        error,
        this.logger,
        providerKey,
        "sync-series-chapters",
      );
    }
  }
}
