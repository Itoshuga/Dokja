CREATE TABLE "releases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chapter_id" uuid NOT NULL,
	"provider" "provider" NOT NULL,
	"external_id" text NOT NULL,
	"groups" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"released_on" date,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "releases_external_id_not_blank" CHECK (length(btrim("releases"."external_id")) > 0)
);
--> statement-breakpoint
ALTER TABLE "releases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "chapters" ADD COLUMN "number_label" varchar(40);--> statement-breakpoint
UPDATE "chapters" SET "number_label" = trim_scale("number")::text;--> statement-breakpoint
ALTER TABLE "chapters" ALTER COLUMN "number_label" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "releases" ADD CONSTRAINT "releases_chapter_id_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "releases_provider_external_id_unique" ON "releases" USING btree ("provider","external_id");--> statement-breakpoint
CREATE INDEX "releases_chapter_id_idx" ON "releases" USING btree ("chapter_id");--> statement-breakpoint
CREATE INDEX "releases_released_on_idx" ON "releases" USING btree ("released_on");--> statement-breakpoint
CREATE INDEX "chapters_series_number_idx" ON "chapters" USING btree ("series_id","number");--> statement-breakpoint
DROP INDEX "chapters_canonical_identity_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "chapters_canonical_identity_unique" ON "chapters" USING btree ("series_id","number_label",coalesce("volume", 0),"variant");--> statement-breakpoint
ALTER TABLE "chapters" ADD CONSTRAINT "chapters_number_label_format" CHECK ("chapters"."number_label" ~ '^(0|[1-9][0-9]*)(\.[0-9]+)?$' and "chapters"."number" = "chapters"."number_label"::numeric);--> statement-breakpoint
CREATE POLICY "releases_public_read" ON "releases" AS PERMISSIVE FOR SELECT TO "anon", "authenticated" USING (true);
