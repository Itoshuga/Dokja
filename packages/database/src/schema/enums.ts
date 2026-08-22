import {
  ACTIVITY_DATE_SOURCES,
  READING_ACTIVITY_TYPES,
  PROGRESS_CONTEXTS,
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
export const outboxEventTypeEnum = pgEnum("outbox_event_type", [
  "CHAPTERS_DISCOVERED",
]);
export const notificationTypeEnum = pgEnum("notification_type", [
  "NEW_CHAPTER",
]);
export const activityDateSourceEnum = pgEnum(
  "activity_date_source",
  ACTIVITY_DATE_SOURCES,
);
export const readingActivityTypeEnum = pgEnum(
  "reading_activity_type",
  READING_ACTIVITY_TYPES,
);
export const progressContextEnum = pgEnum(
  "progress_context",
  PROGRESS_CONTEXTS,
);
export const notificationDeliveryChannelEnum = pgEnum(
  "notification_delivery_channel",
  ["WEB_PUSH"],
);
export const notificationDeliveryStatusEnum = pgEnum(
  "notification_delivery_status",
  ["PENDING", "ACCEPTED", "FAILED", "SKIPPED"],
);
