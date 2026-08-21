import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { URL } from "node:url";

const migration = readFileSync(
  new URL("../drizzle/0000_initial_canonical_schema.sql", import.meta.url),
  "utf8",
);
const releaseMigration = readFileSync(
  new URL("../drizzle/0001_add_release_chapter_sync.sql", import.meta.url),
  "utf8",
);
const syncScheduleMigration = readFileSync(
  new URL("../drizzle/0002_add_automatic_sync_schedule.sql", import.meta.url),
  "utf8",
);
const notificationsMigration = readFileSync(
  new URL("../drizzle/0003_add_in_app_notifications.sql", import.meta.url),
  "utf8",
);
const libraryStatusesMigration = readFileSync(
  new URL("../drizzle/0004_advance_library_statuses.sql", import.meta.url),
  "utf8",
);
const webPushMigration = readFileSync(
  new URL("../drizzle/0005_add_web_push_delivery.sql", import.meta.url),
  "utf8",
);

test("a provider resource can map to only one canonical series", () => {
  assert.match(
    migration,
    /CREATE UNIQUE INDEX "series_sources_provider_external_id_unique"[\s\S]*\("provider","external_id"\)/,
  );
  assert.match(
    migration,
    /"series_sources_series_id_series_id_fk"[\s\S]*ON DELETE cascade/,
  );
});

test("a user can add a series to the library only once", () => {
  assert.match(
    migration,
    /CREATE UNIQUE INDEX "library_entries_user_series_unique"[\s\S]*\("user_id","series_id"\)/,
  );
  assert.match(
    migration,
    /"library_entries_user_id_users_id_fk"[\s\S]*REFERENCES "auth"\."users"[\s\S]*ON DELETE cascade/,
  );
  assert.match(
    migration,
    /"library_entries_series_id_series_id_fk"[\s\S]*ON DELETE restrict/,
  );
});

test("a user can mark a chapter as read only once", () => {
  assert.match(
    migration,
    /CONSTRAINT "chapter_progress_user_chapter_pk" PRIMARY KEY\("user_id","chapter_id"\)/,
  );
  assert.match(
    migration,
    /"chapter_progress_chapter_id_chapters_id_fk"[\s\S]*ON DELETE restrict/,
  );
});

test("chapter numbers remain sortable and allow explicit variants", () => {
  assert.match(migration, /"number" numeric\(12, 3\) NOT NULL/);
  assert.match(
    migration,
    /CREATE UNIQUE INDEX "chapters_canonical_identity_unique"[\s\S]*\("series_id","number",coalesce\("volume", 0\),"variant"\)/,
  );
  assert.match(
    migration,
    /"chapters_series_id_series_id_fk"[\s\S]*ON DELETE cascade/,
  );
});

test("Supabase auth stays external and user data is protected by RLS", () => {
  assert.doesNotMatch(migration, /CREATE TABLE "auth"\."users"/);
  assert.match(
    migration,
    /ALTER TABLE "library_entries" ENABLE ROW LEVEL SECURITY/,
  );
  assert.match(
    migration,
    /CREATE POLICY "library_entries_select_own"[\s\S]*auth\.uid\(\)[\s\S]*"user_id"/,
  );
  assert.match(
    migration,
    /ALTER TABLE "series_sources" ENABLE ROW LEVEL SECURITY/,
  );
  assert.doesNotMatch(migration, /POLICY "series_sources_public/);
});

test("chapter labels preserve source identity while number remains sortable", () => {
  assert.match(releaseMigration, /ADD COLUMN "number_label" varchar\(40\)/);
  assert.match(
    releaseMigration,
    /UPDATE "chapters" SET "number_label" = trim_scale\("number"\)::text/,
  );
  assert.match(releaseMigration, /ALTER COLUMN "number_label" SET NOT NULL/);
  assert.match(
    releaseMigration,
    /CREATE UNIQUE INDEX "chapters_canonical_identity_unique"[\s\S]*\("series_id","number_label",coalesce\("volume", 0\),"variant"\)/,
  );
  assert.match(
    releaseMigration,
    /"number" = "chapters"\."number_label"::numeric/,
  );
});

test("external releases have a stable identity and cannot be orphaned", () => {
  assert.match(releaseMigration, /CREATE TABLE "releases"/);
  assert.match(
    releaseMigration,
    /"groups" jsonb DEFAULT '\[\]'::jsonb NOT NULL/,
  );
  assert.match(releaseMigration, /"released_on" date/);
  assert.match(
    releaseMigration,
    /CREATE UNIQUE INDEX "releases_provider_external_id_unique"[\s\S]*\("provider","external_id"\)/,
  );
  assert.match(
    releaseMigration,
    /"releases_chapter_id_chapters_id_fk"[\s\S]*REFERENCES "public"\."chapters"[\s\S]*ON DELETE cascade/,
  );
  assert.match(
    releaseMigration,
    /CREATE INDEX "releases_chapter_id_idx"[\s\S]*\("chapter_id"\)/,
  );
  assert.match(
    releaseMigration,
    /CREATE POLICY "releases_public_read"[\s\S]*TO "anon", "authenticated" USING \(true\)/,
  );
});

test("automatic sync metadata is indexed and existing sources are staggered", () => {
  assert.match(syncScheduleMigration, /CREATE TYPE "public"\."sync_status"/);
  assert.match(syncScheduleMigration, /ADD COLUMN "next_sync_at"/);
  assert.match(
    syncScheduleMigration,
    /UPDATE "series_sources"[\s\S]*hashtext\("series_id"::text\)[\s\S]*86400000/,
  );
  assert.match(
    syncScheduleMigration,
    /ALTER COLUMN "next_sync_at" SET NOT NULL/,
  );
  assert.match(
    syncScheduleMigration,
    /CREATE INDEX "series_sources_provider_next_sync_at_idx"[\s\S]*\("provider","next_sync_at"\)/,
  );
  assert.match(syncScheduleMigration, /"last_sync_status" "sync_status"/);
  assert.match(syncScheduleMigration, /"last_sync_attempt_at"/);
  assert.match(syncScheduleMigration, /"last_sync_error" varchar\(500\)/);
  assert.match(syncScheduleMigration, /"consecutive_sync_failures" integer/);
  assert.match(
    syncScheduleMigration,
    /SET[\s\S]*"last_sync_status" = 'SUCCESS'[\s\S]*WHERE "last_synced_at" IS NOT NULL/,
  );
});

test("chapter discovery uses a durable idempotent outbox", () => {
  assert.match(notificationsMigration, /CREATE TABLE "outbox_events"/);
  assert.match(
    notificationsMigration,
    /CREATE UNIQUE INDEX "outbox_events_idempotency_key_unique"[\s\S]*\("idempotency_key"\)/,
  );
  assert.match(
    notificationsMigration,
    /CREATE INDEX "outbox_events_pending_idx"[\s\S]*WHERE "outbox_events"\."processed_at" is null/,
  );
});

test("notifications enforce user-event idempotence and user isolation", () => {
  assert.match(notificationsMigration, /CREATE TABLE "notifications"/);
  assert.match(notificationsMigration, /"read_at" timestamp/);
  assert.match(
    notificationsMigration,
    /CREATE UNIQUE INDEX "notifications_user_event_unique"[\s\S]*\("user_id","event_id"\)/,
  );
  assert.match(
    notificationsMigration,
    /CREATE INDEX "notifications_user_unread_idx"[\s\S]*WHERE "notifications"\."read_at" is null/,
  );
  assert.match(
    notificationsMigration,
    /"notifications_user_id_users_id_fk"[\s\S]*ON DELETE cascade/,
  );
  assert.match(
    notificationsMigration,
    /CREATE POLICY "notifications_select_own"[\s\S]*auth\.uid\(\)[\s\S]*"user_id"/,
  );
});

test("notification chapter snapshots survive chapter deletion", () => {
  assert.match(notificationsMigration, /CREATE TABLE "notification_chapters"/);
  assert.match(
    notificationsMigration,
    /"number_label_snapshot" varchar\(40\) NOT NULL/,
  );
  assert.match(
    notificationsMigration,
    /"notification_chapters_chapter_id_chapters_id_fk"[\s\S]*ON DELETE set null/,
  );
  assert.match(
    notificationsMigration,
    /ADD COLUMN "notify_new_chapters" boolean DEFAULT true NOT NULL/,
  );
});

test("advanced library defaults new entries to Planned and supports large libraries", () => {
  assert.match(
    libraryStatusesMigration,
    /ALTER COLUMN "status" SET DEFAULT 'PLANNED'/,
  );
  assert.match(
    libraryStatusesMigration,
    /ALTER COLUMN "notify_new_chapters" SET DEFAULT false/,
  );
  assert.match(
    libraryStatusesMigration,
    /CREATE INDEX "library_entries_user_status_updated_idx"[\s\S]*\("user_id","status","updated_at"\)/,
  );
  assert.match(
    libraryStatusesMigration,
    /CREATE INDEX "chapters_series_created_at_idx"[\s\S]*\("series_id","created_at"\)/,
  );
});

test("web push subscriptions are unique, bounded and owned by auth users", () => {
  assert.match(webPushMigration, /CREATE TABLE "push_subscriptions"/);
  assert.match(
    webPushMigration,
    /CREATE UNIQUE INDEX "push_subscriptions_endpoint_unique"[\s\S]*\("endpoint"\)/,
  );
  assert.match(
    webPushMigration,
    /push_subscriptions_endpoint_length_check[\s\S]*between 1 and 4096/,
  );
  assert.match(
    webPushMigration,
    /"push_subscriptions_user_id_users_id_fk"[\s\S]*ON DELETE cascade/,
  );
  assert.match(
    webPushMigration,
    /CREATE POLICY "push_subscriptions_select_own"[\s\S]*auth\.uid\(\)[\s\S]*"user_id"/,
  );
});

test("web push deliveries are durable and idempotent per notification and device", () => {
  assert.match(webPushMigration, /CREATE TABLE "notification_deliveries"/);
  assert.match(
    webPushMigration,
    /CREATE UNIQUE INDEX "notification_deliveries_identity_unique"[\s\S]*\("notification_id","subscription_id","channel"\)/,
  );
  assert.match(
    webPushMigration,
    /CREATE INDEX "notification_deliveries_pending_idx"[\s\S]*"status" = 'PENDING'/,
  );
  assert.match(
    webPushMigration,
    /"notification_deliveries_subscription_id_push_subscriptions_id_fk"[\s\S]*ON DELETE cascade/,
  );
});
