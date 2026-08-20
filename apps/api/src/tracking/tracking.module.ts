import { Module } from "@nestjs/common";
import { CatalogModule } from "../catalog/catalog.module";

import { DatabaseTrackingPersistence } from "./database-tracking.persistence";
import {
  ChapterProgressController,
  LibraryController,
  SeriesTrackingController,
} from "./tracking.controller";
import { TRACKING_PERSISTENCE } from "./tracking.contracts";
import { TrackingService } from "./tracking.service";

@Module({
  imports: [CatalogModule],
  controllers: [
    SeriesTrackingController,
    LibraryController,
    ChapterProgressController,
  ],
  providers: [
    TrackingService,
    DatabaseTrackingPersistence,
    {
      provide: TRACKING_PERSISTENCE,
      useExisting: DatabaseTrackingPersistence,
    },
  ],
})
export class TrackingModule {}
