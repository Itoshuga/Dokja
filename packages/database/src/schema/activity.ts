import {
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { chapters, series } from "./catalog.js";
import { activityDateSourceEnum } from "./enums.js";
import { outboxEvents } from "./notifications.js";

const activityTimestamp = (name: "discovered_at" | "activity_at") =>
  timestamp(name, { mode: "date", precision: 3, withTimezone: true }).notNull();

export const chapterDiscoveries = pgTable(
  "chapter_discoveries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    seriesId: uuid("series_id")
      .notNull()
      .references(() => series.id, { onDelete: "cascade" }),
    chapterId: uuid("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => outboxEvents.id, { onDelete: "restrict" }),
    discoveredAt: activityTimestamp("discovered_at"),
    activityAt: activityTimestamp("activity_at"),
    dateSource: activityDateSourceEnum("date_source").notNull(),
  },
  (table) => [
    uniqueIndex("chapter_discoveries_chapter_unique").on(table.chapterId),
    index("chapter_discoveries_activity_cursor_idx").on(
      table.activityAt.desc(),
      table.batchId.desc(),
      table.dateSource.desc(),
      table.seriesId.desc(),
    ),
    index("chapter_discoveries_series_activity_idx").on(
      table.seriesId,
      table.activityAt.desc(),
    ),
  ],
).enableRLS();
