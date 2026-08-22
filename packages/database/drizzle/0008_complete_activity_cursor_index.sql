DROP INDEX "chapter_discoveries_activity_cursor_idx";--> statement-breakpoint
CREATE INDEX "chapter_discoveries_activity_cursor_idx" ON "chapter_discoveries" USING btree ("activity_at" DESC NULLS LAST,"batch_id" DESC NULLS LAST,"date_source" DESC NULLS LAST,"series_id" DESC NULLS LAST);
