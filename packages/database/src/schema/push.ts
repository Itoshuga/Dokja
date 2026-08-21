import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUid, authUsers } from "drizzle-orm/supabase";

import {
  notificationDeliveryChannelEnum,
  notificationDeliveryStatusEnum,
} from "./enums.js";
import { notifications } from "./notifications.js";

const timestampWithTimezone = (name: string) =>
  timestamp(name, { mode: "date", precision: 3, withTimezone: true });

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: varchar("p256dh", { length: 256 }).notNull(),
    auth: varchar("auth", { length: 128 }).notNull(),
    createdAt: timestampWithTimezone("created_at").defaultNow().notNull(),
    updatedAt: timestampWithTimezone("updated_at").defaultNow().notNull(),
    lastSuccessAt: timestampWithTimezone("last_success_at"),
    lastFailureAt: timestampWithTimezone("last_failure_at"),
    lastFailureCode: varchar("last_failure_code", { length: 80 }),
  },
  (table) => [
    uniqueIndex("push_subscriptions_endpoint_unique").on(table.endpoint),
    index("push_subscriptions_user_id_idx").on(table.userId),
    check(
      "push_subscriptions_endpoint_length_check",
      sql`char_length(${table.endpoint}) between 1 and 4096`,
    ),
    pgPolicy("push_subscriptions_select_own", {
      for: "select",
      to: authenticatedRole,
      using: sql`${authUid} = ${table.userId}`,
    }),
    pgPolicy("push_subscriptions_insert_own", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`${authUid} = ${table.userId}`,
    }),
    pgPolicy("push_subscriptions_update_own", {
      for: "update",
      to: authenticatedRole,
      using: sql`${authUid} = ${table.userId}`,
      withCheck: sql`${authUid} = ${table.userId}`,
    }),
    pgPolicy("push_subscriptions_delete_own", {
      for: "delete",
      to: authenticatedRole,
      using: sql`${authUid} = ${table.userId}`,
    }),
  ],
).enableRLS();

export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    notificationId: uuid("notification_id")
      .notNull()
      .references(() => notifications.id, { onDelete: "cascade" }),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => pushSubscriptions.id, { onDelete: "cascade" }),
    channel: notificationDeliveryChannelEnum("channel")
      .default("WEB_PUSH")
      .notNull(),
    status: notificationDeliveryStatusEnum("status")
      .default("PENDING")
      .notNull(),
    attemptCount: integer("attempt_count").default(0).notNull(),
    createdAt: timestampWithTimezone("created_at").defaultNow().notNull(),
    updatedAt: timestampWithTimezone("updated_at").defaultNow().notNull(),
    acceptedAt: timestampWithTimezone("accepted_at"),
    failedAt: timestampWithTimezone("failed_at"),
    lastErrorCode: varchar("last_error_code", { length: 80 }),
  },
  (table) => [
    uniqueIndex("notification_deliveries_identity_unique").on(
      table.notificationId,
      table.subscriptionId,
      table.channel,
    ),
    index("notification_deliveries_pending_idx")
      .on(table.createdAt)
      .where(sql`${table.status} = 'PENDING'`),
  ],
).enableRLS();
