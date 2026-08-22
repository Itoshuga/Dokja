CREATE TYPE "public"."progress_context" AS ENUM('USER_ACTION', 'INITIAL_PROGRESS');--> statement-breakpoint
CREATE TYPE "public"."reading_activity_type" AS ENUM('LIBRARY_ADDED', 'LIBRARY_STATUS_CHANGED', 'CHAPTER_PROGRESS_SET', 'CHAPTERS_MARKED_READ_THROUGH', 'INITIAL_PROGRESS_SET');--> statement-breakpoint
CREATE TABLE "reading_activity_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"series_id" uuid NOT NULL,
	"chapter_id" uuid,
	"type" "reading_activity_type" NOT NULL,
	"chapter_count" integer DEFAULT 0 NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb,
	"occurred_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reading_activity_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"onboarding_completed_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "chapter_progress" ADD COLUMN "context" "progress_context" DEFAULT 'USER_ACTION' NOT NULL;--> statement-breakpoint
ALTER TABLE "reading_activity_events" ADD CONSTRAINT "reading_activity_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_activity_events" ADD CONSTRAINT "reading_activity_events_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_activity_events" ADD CONSTRAINT "reading_activity_events_chapter_id_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reading_activity_events_user_occurred_idx" ON "reading_activity_events" USING btree ("user_id","occurred_at");--> statement-breakpoint
CREATE INDEX "reading_activity_events_user_type_occurred_idx" ON "reading_activity_events" USING btree ("user_id","type","occurred_at");--> statement-breakpoint
CREATE INDEX "reading_activity_events_series_idx" ON "reading_activity_events" USING btree ("series_id");--> statement-breakpoint
CREATE POLICY "reading_activity_events_select_own" ON "reading_activity_events" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select auth.uid()) = "reading_activity_events"."user_id");--> statement-breakpoint
CREATE POLICY "user_profiles_select_own" ON "user_profiles" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select auth.uid()) = "user_profiles"."user_id");--> statement-breakpoint
INSERT INTO "public"."user_profiles" (
	"user_id",
	"onboarding_completed_at",
	"created_at",
	"updated_at"
)
SELECT "id", now(), now(), now()
FROM "auth"."users"
ON CONFLICT ("user_id") DO NOTHING;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."dokja_create_user_profile"()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
	INSERT INTO "public"."user_profiles" ("user_id")
	VALUES (NEW."id")
	ON CONFLICT ("user_id") DO NOTHING;
	RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "dokja_auth_user_created"
AFTER INSERT ON "auth"."users"
FOR EACH ROW EXECUTE FUNCTION "public"."dokja_create_user_profile"();
