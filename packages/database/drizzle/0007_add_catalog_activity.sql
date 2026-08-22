CREATE TYPE "public"."activity_date_source" AS ENUM('PUBLISHED', 'DISCOVERED');--> statement-breakpoint
CREATE TABLE "chapter_discoveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"series_id" uuid NOT NULL,
	"chapter_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"discovered_at" timestamp (3) with time zone NOT NULL,
	"activity_at" timestamp (3) with time zone NOT NULL,
	"date_source" "activity_date_source" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chapter_discoveries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "chapter_discoveries" ADD CONSTRAINT "chapter_discoveries_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_discoveries" ADD CONSTRAINT "chapter_discoveries_chapter_id_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_discoveries" ADD CONSTRAINT "chapter_discoveries_batch_id_outbox_events_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."outbox_events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chapter_discoveries_chapter_unique" ON "chapter_discoveries" USING btree ("chapter_id");--> statement-breakpoint
CREATE INDEX "chapter_discoveries_activity_cursor_idx" ON "chapter_discoveries" USING btree ("activity_at" DESC NULLS LAST,"batch_id" DESC NULLS LAST,"date_source" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "chapter_discoveries_series_activity_idx" ON "chapter_discoveries" USING btree ("series_id","activity_at" DESC NULLS LAST);
