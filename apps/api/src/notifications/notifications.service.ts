import { Inject, Injectable, NotFoundException } from "@nestjs/common";

import {
  NOTIFICATIONS_PERSISTENCE,
  type NotificationsPersistence,
} from "./notifications.contracts";

@Injectable()
export class NotificationsService {
  constructor(
    @Inject(NOTIFICATIONS_PERSISTENCE)
    private readonly persistence: NotificationsPersistence,
  ) {}

  async list(userId: string, page: number, perPage: number) {
    const result = await this.persistence.listForUser(userId, page, perPage);
    return {
      data: {
        items: result.items.map((item) => ({
          ...item,
          createdAt: item.createdAt.toISOString(),
          readAt: item.readAt?.toISOString() ?? null,
        })),
        pagination: {
          page: result.page,
          perPage: result.perPage,
          totalItems: result.totalItems,
          totalPages: result.totalPages,
        },
      },
    };
  }

  async unreadCount(userId: string) {
    return { data: { count: await this.persistence.countUnread(userId) } };
  }

  async markRead(userId: string, notificationId: string) {
    const result = await this.persistence.markRead(
      userId,
      notificationId,
      new Date(),
    );
    if (!result) {
      throw new NotFoundException({
        code: "NOTIFICATION_NOT_FOUND",
        message: "Notification introuvable.",
      });
    }
    return {
      data: { id: result.id, readAt: result.readAt?.toISOString() ?? null },
    };
  }

  async markAllRead(userId: string) {
    const updated = await this.persistence.markAllRead(userId, new Date());
    return { data: { updated } };
  }
}
