import type { NotificationPage } from "@dokja/database";

import type { NotificationsPersistence } from "./notifications.contracts";
import { NotificationsService } from "./notifications.service";

const USER_A = "00000000-0000-4000-8000-0000000000a1";
const USER_B = "00000000-0000-4000-8000-0000000000b2";
const NOTIFICATION_ID = "00000000-0000-4000-8000-000000000010";

class MemoryNotificationsPersistence implements NotificationsPersistence {
  readonly readAt = new Map<string, Date>();

  listForUser(userId: string, page: number, perPage: number) {
    const result: NotificationPage = {
      items:
        userId === USER_A
          ? [
              {
                id: NOTIFICATION_ID,
                type: "NEW_CHAPTER",
                readAt: this.readAt.get(`${USER_A}:${NOTIFICATION_ID}`) ?? null,
                createdAt: new Date("2026-08-21T12:00:00.000Z"),
                series: {
                  id: "00000000-0000-4000-8000-000000000001",
                  slug: "solo-leveling",
                  title: "Solo Leveling",
                  coverUrl: null,
                },
                chapters: [
                  {
                    id: "00000000-0000-4000-8000-000000000101",
                    numberLabel: "101",
                  },
                ],
              },
            ]
          : [],
      page,
      perPage,
      totalItems: userId === USER_A ? 1 : 0,
      totalPages: userId === USER_A ? 1 : 0,
    };
    return Promise.resolve(result);
  }

  countUnread(userId: string) {
    return Promise.resolve(
      userId === USER_A && !this.readAt.has(`${USER_A}:${NOTIFICATION_ID}`)
        ? 1
        : 0,
    );
  }

  markRead(userId: string, notificationId: string, readAt: Date) {
    if (userId !== USER_A || notificationId !== NOTIFICATION_ID) {
      return Promise.resolve(null);
    }
    const key = `${userId}:${notificationId}`;
    const firstReadAt = this.readAt.get(key) ?? readAt;
    this.readAt.set(key, firstReadAt);
    return Promise.resolve({ id: notificationId, readAt: firstReadAt });
  }

  markAllRead(userId: string, readAt: Date) {
    if (userId !== USER_A) return Promise.resolve(0);
    const key = `${userId}:${NOTIFICATION_ID}`;
    if (this.readAt.has(key)) return Promise.resolve(0);
    this.readAt.set(key, readAt);
    return Promise.resolve(1);
  }
}

describe("NotificationsService", () => {
  let persistence: MemoryNotificationsPersistence;
  let service: NotificationsService;

  beforeEach(() => {
    persistence = new MemoryNotificationsPersistence();
    service = new NotificationsService(persistence);
  });

  it("lists and counts only the authenticated user's notifications", async () => {
    await expect(service.list(USER_A, 1, 20)).resolves.toMatchObject({
      data: { pagination: { totalItems: 1 } },
    });
    await expect(service.unreadCount(USER_A)).resolves.toEqual({
      data: { count: 1 },
    });
    await expect(service.list(USER_B, 1, 20)).resolves.toMatchObject({
      data: { pagination: { totalItems: 0 } },
    });
  });

  it("cannot mark another user's notification as read", async () => {
    await expect(
      service.markRead(USER_B, NOTIFICATION_ID),
    ).rejects.toMatchObject({ status: 404 });
    await expect(service.unreadCount(USER_A)).resolves.toEqual({
      data: { count: 1 },
    });
  });

  it("marks one notification idempotently and preserves its first read_at", async () => {
    const first = await service.markRead(USER_A, NOTIFICATION_ID);
    const repeated = await service.markRead(USER_A, NOTIFICATION_ID);
    expect(repeated.data.readAt).toBe(first.data.readAt);
    await expect(service.unreadCount(USER_A)).resolves.toEqual({
      data: { count: 0 },
    });
  });

  it("marks all unread notifications with one persistence operation", async () => {
    await expect(service.markAllRead(USER_A)).resolves.toEqual({
      data: { updated: 1 },
    });
    await expect(service.markAllRead(USER_A)).resolves.toEqual({
      data: { updated: 0 },
    });
  });
});
