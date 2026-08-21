ALTER TABLE "library_entries" ALTER COLUMN "status" SET DEFAULT 'PLANNED';--> statement-breakpoint
ALTER TABLE "library_entries" ALTER COLUMN "notify_new_chapters" SET DEFAULT false;--> statement-breakpoint
CREATE INDEX "chapters_series_created_at_idx" ON "chapters" USING btree ("series_id","created_at");--> statement-breakpoint
CREATE INDEX "library_entries_user_status_updated_idx" ON "library_entries" USING btree ("user_id","status","updated_at");
