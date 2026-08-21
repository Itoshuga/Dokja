import { sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUid, authUsers } from "drizzle-orm/supabase";

import { chapters, series } from "./catalog.js";
import { notificationTypeEnum, outboxEventTypeEnum } from "./enums.js";

const createdAt = () =>
  timestamp("created_at", {
    mode: "date",
    precision: 3,
    withTimezone: true,
  })
    .defaultNow()
    .notNull();

export type ChaptersDiscoveredPayload = Readonly<{
  chapterIds: readonly string[];
}>;

export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    type: outboxEventTypeEnum("type").notNull(),
    aggregateId: uuid("aggregate_id").references(() => series.id, {
      onDelete: "set null",
    }),
    idempotencyKey: varchar("idempotency_key", { length: 160 }).notNull(),
    payload: jsonb("payload").$type<ChaptersDiscoveredPayload>().notNull(),
    createdAt: createdAt(),
    dispatchedAt: timestamp("dispatched_at", {
      mode: "date",
      precision: 3,
      withTimezone: true,
    }),
    processedAt: timestamp("processed_at", {
      mode: "date",
      precision: 3,
      withTimezone: true,
    }),
  },
  (table) => [
    uniqueIndex("outbox_events_idempotency_key_unique").on(
      table.idempotencyKey,
    ),
    index("outbox_events_pending_idx")
      .on(table.createdAt)
      .where(sql`${table.processedAt} is null`),
  ],
).enableRLS();

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => outboxEvents.id, { onDelete: "restrict" }),
    type: notificationTypeEnum("type").notNull(),
    seriesId: uuid("series_id").references(() => series.id, {
      onDelete: "set null",
    }),
    seriesSlugSnapshot: varchar("series_slug_snapshot", {
      length: 180,
    }).notNull(),
    seriesTitleSnapshot: text("series_title_snapshot").notNull(),
    createdAt: createdAt(),
    readAt: timestamp("read_at", {
      mode: "date",
      precision: 3,
      withTimezone: true,
    }),
  },
  (table) => [
    uniqueIndex("notifications_user_event_unique").on(
      table.userId,
      table.eventId,
    ),
    index("notifications_user_created_at_idx").on(
      table.userId,
      table.createdAt.desc(),
    ),
    index("notifications_user_unread_idx")
      .on(table.userId)
      .where(sql`${table.readAt} is null`),
    pgPolicy("notifications_select_own", {
      for: "select",
      to: authenticatedRole,
      using: sql`${authUid} = ${table.userId}`,
    }),
    pgPolicy("notifications_update_own", {
      for: "update",
      to: authenticatedRole,
      using: sql`${authUid} = ${table.userId}`,
      withCheck: sql`${authUid} = ${table.userId}`,
    }),
  ],
).enableRLS();

export const notificationChapters = pgTable(
  "notification_chapters",
  {
    notificationId: uuid("notification_id")
      .notNull()
      .references(() => notifications.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    chapterId: uuid("chapter_id").references(() => chapters.id, {
      onDelete: "set null",
    }),
    numberLabelSnapshot: varchar("number_label_snapshot", {
      length: 40,
    }).notNull(),
  },
  (table) => [
    primaryKey({
      name: "notification_chapters_pk",
      columns: [table.notificationId, table.position],
    }),
    uniqueIndex("notification_chapters_identity_unique")
      .on(table.notificationId, table.chapterId)
      .where(sql`${table.chapterId} is not null`),
    pgPolicy("notification_chapters_select_own", {
      for: "select",
      to: authenticatedRole,
      using: sql`exists (
        select 1 from ${notifications}
        where ${notifications.id} = ${table.notificationId}
          and ${notifications.userId} = ${authUid}
      )`,
    }),
  ],
).enableRLS();
