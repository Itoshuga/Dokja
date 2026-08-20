CREATE TYPE "public"."library_status" AS ENUM('READING', 'PLANNED', 'COMPLETED', 'PAUSED', 'DROPPED');--> statement-breakpoint
CREATE TYPE "public"."provider" AS ENUM('MANGA_UPDATES', 'MANGADEX', 'ANILIST', 'MYANIMELIST', 'COMICVINE');--> statement-breakpoint
CREATE TYPE "public"."series_status" AS ENUM('ONGOING', 'COMPLETED', 'HIATUS', 'CANCELLED', 'UNKNOWN');--> statement-breakpoint
CREATE TYPE "public"."series_title_type" AS ENUM('ALTERNATIVE', 'OFFICIAL', 'ROMANIZED');--> statement-breakpoint
CREATE TYPE "public"."series_type" AS ENUM('MANGA', 'MANHWA', 'MANHUA', 'COMIC', 'BANDE_DESSINEE', 'WEBTOON', 'LIGHT_NOVEL', 'OTHER');--> statement-breakpoint
CREATE TABLE "chapter_progress" (
	"user_id" uuid NOT NULL,
	"chapter_id" uuid NOT NULL,
	"read_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chapter_progress_user_chapter_pk" PRIMARY KEY("user_id","chapter_id")
);
--> statement-breakpoint
ALTER TABLE "chapter_progress" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chapters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"series_id" uuid NOT NULL,
	"number" numeric(12, 3) NOT NULL,
	"volume" numeric(8, 2),
	"variant" varchar(80) DEFAULT 'main' NOT NULL,
	"title" text,
	"published_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chapters_number_non_negative" CHECK ("chapters"."number" >= 0),
	CONSTRAINT "chapters_volume_positive" CHECK ("chapters"."volume" is null or "chapters"."volume" > 0),
	CONSTRAINT "chapters_variant_not_blank" CHECK (length(btrim("chapters"."variant")) > 0)
);
--> statement-breakpoint
ALTER TABLE "chapters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "library_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"series_id" uuid NOT NULL,
	"status" "library_status" DEFAULT 'READING' NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "library_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "series" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(180) NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"type" "series_type" NOT NULL,
	"status" "series_status" DEFAULT 'UNKNOWN' NOT NULL,
	"original_language" varchar(35),
	"publication_year" smallint,
	"cover_url" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "series_title_not_blank" CHECK (length(btrim("series"."title")) > 0),
	CONSTRAINT "series_slug_format" CHECK ("series"."slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
	CONSTRAINT "series_publication_year_range" CHECK ("series"."publication_year" is null or "series"."publication_year" between 1000 and 9999)
);
--> statement-breakpoint
ALTER TABLE "series" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "series_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"series_id" uuid NOT NULL,
	"provider" "provider" NOT NULL,
	"external_id" text NOT NULL,
	"external_url" text,
	"raw_data" jsonb,
	"last_synced_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "series_sources_external_id_not_blank" CHECK (length(btrim("series_sources"."external_id")) > 0)
);
--> statement-breakpoint
ALTER TABLE "series_sources" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "series_titles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"series_id" uuid NOT NULL,
	"title" text NOT NULL,
	"language" varchar(35) DEFAULT 'und' NOT NULL,
	"type" "series_title_type" NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "series_titles_title_not_blank" CHECK (length(btrim("series_titles"."title")) > 0),
	CONSTRAINT "series_titles_language_not_blank" CHECK (length(btrim("series_titles"."language")) > 0)
);
--> statement-breakpoint
ALTER TABLE "series_titles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "chapter_progress" ADD CONSTRAINT "chapter_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_progress" ADD CONSTRAINT "chapter_progress_chapter_id_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapters"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapters" ADD CONSTRAINT "chapters_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_entries" ADD CONSTRAINT "library_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_entries" ADD CONSTRAINT "library_entries_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "series_sources" ADD CONSTRAINT "series_sources_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "series_titles" ADD CONSTRAINT "series_titles_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chapter_progress_chapter_id_idx" ON "chapter_progress" USING btree ("chapter_id");--> statement-breakpoint
CREATE UNIQUE INDEX "chapters_canonical_identity_unique" ON "chapters" USING btree ("series_id","number",coalesce("volume", 0),"variant");--> statement-breakpoint
CREATE UNIQUE INDEX "library_entries_user_series_unique" ON "library_entries" USING btree ("user_id","series_id");--> statement-breakpoint
CREATE INDEX "library_entries_series_id_idx" ON "library_entries" USING btree ("series_id");--> statement-breakpoint
CREATE UNIQUE INDEX "series_slug_unique" ON "series" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "series_title_lower_idx" ON "series" USING btree (lower("title"));--> statement-breakpoint
CREATE UNIQUE INDEX "series_sources_provider_external_id_unique" ON "series_sources" USING btree ("provider","external_id");--> statement-breakpoint
CREATE INDEX "series_sources_series_id_idx" ON "series_sources" USING btree ("series_id");--> statement-breakpoint
CREATE UNIQUE INDEX "series_titles_identity_unique" ON "series_titles" USING btree ("series_id",lower("title"),"language","type");--> statement-breakpoint
CREATE INDEX "series_titles_title_lower_idx" ON "series_titles" USING btree (lower("title"));--> statement-breakpoint
CREATE POLICY "chapter_progress_select_own" ON "chapter_progress" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select auth.uid()) = "chapter_progress"."user_id");--> statement-breakpoint
CREATE POLICY "chapter_progress_insert_own" ON "chapter_progress" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((select auth.uid()) = "chapter_progress"."user_id");--> statement-breakpoint
CREATE POLICY "chapter_progress_update_own" ON "chapter_progress" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((select auth.uid()) = "chapter_progress"."user_id") WITH CHECK ((select auth.uid()) = "chapter_progress"."user_id");--> statement-breakpoint
CREATE POLICY "chapter_progress_delete_own" ON "chapter_progress" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((select auth.uid()) = "chapter_progress"."user_id");--> statement-breakpoint
CREATE POLICY "chapters_public_read" ON "chapters" AS PERMISSIVE FOR SELECT TO "anon", "authenticated" USING (true);--> statement-breakpoint
CREATE POLICY "library_entries_select_own" ON "library_entries" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select auth.uid()) = "library_entries"."user_id");--> statement-breakpoint
CREATE POLICY "library_entries_insert_own" ON "library_entries" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((select auth.uid()) = "library_entries"."user_id");--> statement-breakpoint
CREATE POLICY "library_entries_update_own" ON "library_entries" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((select auth.uid()) = "library_entries"."user_id") WITH CHECK ((select auth.uid()) = "library_entries"."user_id");--> statement-breakpoint
CREATE POLICY "library_entries_delete_own" ON "library_entries" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((select auth.uid()) = "library_entries"."user_id");--> statement-breakpoint
CREATE POLICY "series_public_read" ON "series" AS PERMISSIVE FOR SELECT TO "anon", "authenticated" USING (true);--> statement-breakpoint
CREATE POLICY "series_titles_public_read" ON "series_titles" AS PERMISSIVE FOR SELECT TO "anon", "authenticated" USING (true);