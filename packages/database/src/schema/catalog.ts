import type { CanonicalReleaseGroup } from "@dokja/domain";
import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgPolicy,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { anonRole, authenticatedRole } from "drizzle-orm/supabase";

import {
  providerEnum,
  seriesStatusEnum,
  seriesTitleTypeEnum,
  seriesTypeEnum,
  syncStatusEnum,
} from "./enums.js";

const technicalTimestamp = (name: "created_at" | "updated_at") =>
  timestamp(name, { mode: "date", precision: 3, withTimezone: true })
    .defaultNow()
    .notNull();

export const series = pgTable(
  "series",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: varchar("slug", { length: 180 }).notNull(),
    title: text("title").notNull(),
    description: text("description"),
    type: seriesTypeEnum("type").notNull(),
    status: seriesStatusEnum("status").default("UNKNOWN").notNull(),
    originalLanguage: varchar("original_language", { length: 35 }),
    publicationYear: smallint("publication_year"),
    coverUrl: text("cover_url"),
    createdAt: technicalTimestamp("created_at"),
    updatedAt: technicalTimestamp("updated_at"),
  },
  (table) => [
    uniqueIndex("series_slug_unique").on(table.slug),
    index("series_title_lower_idx").on(sql`lower(${table.title})`),
    check("series_title_not_blank", sql`length(btrim(${table.title})) > 0`),
    check(
      "series_slug_format",
      sql`${table.slug} ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`,
    ),
    check(
      "series_publication_year_range",
      sql`${table.publicationYear} is null or ${table.publicationYear} between 1000 and 9999`,
    ),
    pgPolicy("series_public_read", {
      for: "select",
      to: [anonRole, authenticatedRole],
      using: sql`true`,
    }),
  ],
).enableRLS();

export const seriesTitles = pgTable(
  "series_titles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    seriesId: uuid("series_id")
      .notNull()
      .references(() => series.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    language: varchar("language", { length: 35 }).default("und").notNull(),
    type: seriesTitleTypeEnum("type").notNull(),
    createdAt: technicalTimestamp("created_at"),
  },
  (table) => [
    uniqueIndex("series_titles_identity_unique").on(
      table.seriesId,
      sql`lower(${table.title})`,
      table.language,
      table.type,
    ),
    index("series_titles_title_lower_idx").on(sql`lower(${table.title})`),
    check(
      "series_titles_title_not_blank",
      sql`length(btrim(${table.title})) > 0`,
    ),
    check(
      "series_titles_language_not_blank",
      sql`length(btrim(${table.language})) > 0`,
    ),
    pgPolicy("series_titles_public_read", {
      for: "select",
      to: [anonRole, authenticatedRole],
      using: sql`true`,
    }),
  ],
).enableRLS();

export const seriesSources = pgTable(
  "series_sources",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    seriesId: uuid("series_id")
      .notNull()
      .references(() => series.id, { onDelete: "cascade" }),
    provider: providerEnum("provider").notNull(),
    externalId: text("external_id").notNull(),
    externalUrl: text("external_url"),
    rawData: jsonb("raw_data").$type<unknown>(),
    lastSyncedAt: timestamp("last_synced_at", {
      mode: "date",
      precision: 3,
      withTimezone: true,
    }),
    nextSyncAt: timestamp("next_sync_at", {
      mode: "date",
      precision: 3,
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    lastSyncStatus: syncStatusEnum("last_sync_status")
      .default("NEVER_SYNCED")
      .notNull(),
    lastSyncAttemptAt: timestamp("last_sync_attempt_at", {
      mode: "date",
      precision: 3,
      withTimezone: true,
    }),
    lastSyncError: varchar("last_sync_error", { length: 500 }),
    consecutiveSyncFailures: integer("consecutive_sync_failures")
      .default(0)
      .notNull(),
    createdAt: technicalTimestamp("created_at"),
    updatedAt: technicalTimestamp("updated_at"),
  },
  (table) => [
    uniqueIndex("series_sources_provider_external_id_unique").on(
      table.provider,
      table.externalId,
    ),
    index("series_sources_series_id_idx").on(table.seriesId),
    index("series_sources_provider_next_sync_at_idx").on(
      table.provider,
      table.nextSyncAt,
    ),
    check(
      "series_sources_external_id_not_blank",
      sql`length(btrim(${table.externalId})) > 0`,
    ),
    check(
      "series_sources_consecutive_sync_failures_non_negative",
      sql`${table.consecutiveSyncFailures} >= 0`,
    ),
  ],
).enableRLS();

export const chapters = pgTable(
  "chapters",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    seriesId: uuid("series_id")
      .notNull()
      .references(() => series.id, { onDelete: "cascade" }),
    number: numeric("number", {
      mode: "string",
      precision: 12,
      scale: 3,
    }).notNull(),
    numberLabel: varchar("number_label", { length: 40 }).notNull(),
    volume: numeric("volume", {
      mode: "string",
      precision: 8,
      scale: 2,
    }),
    variant: varchar("variant", { length: 80 }).default("main").notNull(),
    title: text("title"),
    publishedAt: timestamp("published_at", {
      mode: "date",
      precision: 3,
      withTimezone: true,
    }),
    createdAt: technicalTimestamp("created_at"),
    updatedAt: technicalTimestamp("updated_at"),
  },
  (table) => [
    uniqueIndex("chapters_canonical_identity_unique").on(
      table.seriesId,
      table.numberLabel,
      sql`coalesce(${table.volume}, 0)`,
      table.variant,
    ),
    index("chapters_series_number_idx").on(table.seriesId, table.number),
    index("chapters_series_created_at_idx").on(table.seriesId, table.createdAt),
    check("chapters_number_non_negative", sql`${table.number} >= 0`),
    check(
      "chapters_number_label_format",
      sql`${table.numberLabel} ~ '^(0|[1-9][0-9]*)(\\.[0-9]+)?$' and ${table.number} = ${table.numberLabel}::numeric`,
    ),
    check(
      "chapters_volume_positive",
      sql`${table.volume} is null or ${table.volume} > 0`,
    ),
    check(
      "chapters_variant_not_blank",
      sql`length(btrim(${table.variant})) > 0`,
    ),
    pgPolicy("chapters_public_read", {
      for: "select",
      to: [anonRole, authenticatedRole],
      using: sql`true`,
    }),
  ],
).enableRLS();

export const releases = pgTable(
  "releases",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    chapterId: uuid("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    provider: providerEnum("provider").notNull(),
    externalId: text("external_id").notNull(),
    groups: jsonb("groups")
      .$type<readonly CanonicalReleaseGroup[]>()
      .default(sql`'[]'::jsonb`)
      .notNull(),
    releasedOn: date("released_on", { mode: "string" }),
    createdAt: technicalTimestamp("created_at"),
    updatedAt: technicalTimestamp("updated_at"),
  },
  (table) => [
    uniqueIndex("releases_provider_external_id_unique").on(
      table.provider,
      table.externalId,
    ),
    index("releases_chapter_id_idx").on(table.chapterId),
    index("releases_released_on_idx").on(table.releasedOn),
    check(
      "releases_external_id_not_blank",
      sql`length(btrim(${table.externalId})) > 0`,
    ),
    pgPolicy("releases_public_read", {
      for: "select",
      to: [anonRole, authenticatedRole],
      using: sql`true`,
    }),
  ],
).enableRLS();
