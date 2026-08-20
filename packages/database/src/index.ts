export { createDatabase } from "./client.js";
export type { Database } from "./client.js";
export { ChapterRepository } from "./repositories/chapter.repository.js";
export type {
  ChapterSyncPersistenceResult,
  SeriesSourceLookup,
} from "./repositories/chapter.repository.js";
export { SyncScheduleRepository } from "./repositories/sync-schedule.repository.js";
export type { SyncFailureMetadata } from "./repositories/sync-schedule.repository.js";
export { SeriesRepository } from "./repositories/series.repository.js";
export type { SeriesImportResult } from "./repositories/series.repository.js";
export { TrackingRepository } from "./repositories/tracking.repository.js";
export type {
  LibraryItemRecord,
  ProgressSnapshot,
  SeriesDetailRecord,
  TrackingChapter,
} from "./repositories/tracking.repository.js";
export { schema } from "./schema/index.js";
export * from "./schema/catalog.js";
export * from "./schema/enums.js";
export * from "./schema/user-data.js";
