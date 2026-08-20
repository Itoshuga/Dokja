CREATE TYPE "public"."sync_status" AS ENUM('NEVER_SYNCED', 'SUCCESS', 'FAILED');--> statement-breakpoint
ALTER TABLE "series_sources" ADD COLUMN "next_sync_at" timestamp (3) with time zone;--> statement-breakpoint
UPDATE "series_sources"
SET "next_sync_at" = now() + (
	mod(abs(hashtext("series_id"::text)::bigint), 86400000) * interval '1 millisecond'
);--> statement-breakpoint
ALTER TABLE "series_sources" ALTER COLUMN "next_sync_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "series_sources" ALTER COLUMN "next_sync_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "series_sources" ADD COLUMN "last_sync_status" "sync_status" DEFAULT 'NEVER_SYNCED' NOT NULL;--> statement-breakpoint
ALTER TABLE "series_sources" ADD COLUMN "last_sync_attempt_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "series_sources" ADD COLUMN "last_sync_error" varchar(500);--> statement-breakpoint
ALTER TABLE "series_sources" ADD COLUMN "consecutive_sync_failures" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "series_sources"
SET
	"last_sync_status" = 'SUCCESS',
	"last_sync_attempt_at" = "last_synced_at"
WHERE "last_synced_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "series_sources_provider_next_sync_at_idx" ON "series_sources" USING btree ("provider","next_sync_at");--> statement-breakpoint
ALTER TABLE "series_sources" ADD CONSTRAINT "series_sources_consecutive_sync_failures_non_negative" CHECK ("series_sources"."consecutive_sync_failures" >= 0);
