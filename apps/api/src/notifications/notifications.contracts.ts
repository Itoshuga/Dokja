import type { NotificationPage } from "@dokja/database";

export interface NotificationsPersistence {
  listForUser(
    userId: string,
    page: number,
    perPage: number,
  ): Promise<NotificationPage>;
  countUnread(userId: string): Promise<number>;
  markRead(
    userId: string,
    notificationId: string,
    readAt: Date,
  ): Promise<Readonly<{ id: string; readAt: Date | null }> | null>;
  markAllRead(userId: string, readAt: Date): Promise<number>;
}

export const NOTIFICATIONS_PERSISTENCE = Symbol("NOTIFICATIONS_PERSISTENCE");
