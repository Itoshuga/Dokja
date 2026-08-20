import {
  LIBRARY_STATUSES,
  PROVIDERS,
  SERIES_STATUSES,
  SERIES_TITLE_TYPES,
  SERIES_TYPES,
} from "@dokja/domain";
import { pgEnum } from "drizzle-orm/pg-core";

export const seriesTypeEnum = pgEnum("series_type", SERIES_TYPES);
export const seriesStatusEnum = pgEnum("series_status", SERIES_STATUSES);
export const seriesTitleTypeEnum = pgEnum(
  "series_title_type",
  SERIES_TITLE_TYPES,
);
export const providerEnum = pgEnum("provider", PROVIDERS);
export const libraryStatusEnum = pgEnum("library_status", LIBRARY_STATUSES);
export const syncStatusEnum = pgEnum("sync_status", [
  "NEVER_SYNCED",
  "SUCCESS",
  "FAILED",
]);
