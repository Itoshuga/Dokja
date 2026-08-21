CREATE TYPE "public"."notification_type" AS ENUM('NEW_CHAPTER');--> statement-breakpoint
CREATE TYPE "public"."outbox_event_type" AS ENUM('CHAPTERS_DISCOVERED');--> statement-breakpoint
CREATE TABLE "notification_chapters" (
	"notification_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"chapter_id" uuid,
	"number_label_snapshot" varchar(40) NOT NULL,
	CONSTRAINT "notification_chapters_pk" PRIMARY KEY("notification_id","position")
);
--> statement-breakpoint
ALTER TABLE "notification_chapters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"type" "notification_type" NOT NULL,
	"series_id" uuid,
	"series_slug_snapshot" varchar(180) NOT NULL,
	"series_title_snapshot" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp (3) with time zone
);
--> statement-breakpoint
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "outbox_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "outbox_event_type" NOT NULL,
	"aggregate_id" uuid,
	"idempotency_key" varchar(160) NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"dispatched_at" timestamp (3) with time zone,
	"processed_at" timestamp (3) with time zone
);
--> statement-breakpoint
ALTER TABLE "outbox_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "library_entries" ADD COLUMN "notify_new_chapters" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_chapters" ADD CONSTRAINT "notification_chapters_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_chapters" ADD CONSTRAINT "notification_chapters_chapter_id_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_event_id_outbox_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."outbox_events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_aggregate_id_series_id_fk" FOREIGN KEY ("aggregate_id") REFERENCES "public"."series"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_chapters_identity_unique" ON "notification_chapters" USING btree ("notification_id","chapter_id") WHERE "notification_chapters"."chapter_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_user_event_unique" ON "notifications" USING btree ("user_id","event_id");--> statement-breakpoint
CREATE INDEX "notifications_user_created_at_idx" ON "notifications" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "notifications_user_unread_idx" ON "notifications" USING btree ("user_id") WHERE "notifications"."read_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "outbox_events_idempotency_key_unique" ON "outbox_events" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "outbox_events_pending_idx" ON "outbox_events" USING btree ("created_at") WHERE "outbox_events"."processed_at" is null;--> statement-breakpoint
CREATE POLICY "notification_chapters_select_own" ON "notification_chapters" AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (
        select 1 from "notifications"
        where "notifications"."id" = "notification_chapters"."notification_id"
          and "notifications"."user_id" = (select auth.uid())
      ));--> statement-breakpoint
CREATE POLICY "notifications_select_own" ON "notifications" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((select auth.uid()) = "notifications"."user_id");--> statement-breakpoint
CREATE POLICY "notifications_update_own" ON "notifications" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((select auth.uid()) = "notifications"."user_id") WITH CHECK ((select auth.uid()) = "notifications"."user_id");