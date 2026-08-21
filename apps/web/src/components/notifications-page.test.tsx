import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NotificationBell } from "@/components/notification-bell";
import { NotificationsPage } from "@/components/notifications-page";
import {
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/api";

vi.mock("next/image", () => ({
  default: ({ alt }: { alt: string }) => <span aria-label={alt} />,
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    getNotifications: vi.fn(),
    getUnreadNotificationCount: vi.fn(),
    markAllNotificationsRead: vi.fn(),
    markNotificationRead: vi.fn(),
  };
});

const notification = {
  id: "00000000-0000-4000-8000-000000000010",
  type: "NEW_CHAPTER" as const,
  readAt: null,
  createdAt: new Date().toISOString(),
  series: {
    id: "00000000-0000-4000-8000-000000000001",
    slug: "solo-leveling",
    title: "Solo Leveling",
    coverUrl: null,
  },
  chapters: ["101", "102", "103"].map((numberLabel, index) => ({
    id: `00000000-0000-4000-8000-${String(index + 101).padStart(12, "0")}`,
    numberLabel,
  })),
};

function wrapper(children: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  );
}

describe("notifications UI", () => {
  beforeEach(() => {
    vi.mocked(getNotifications)
      .mockReset()
      .mockResolvedValue({
        data: {
          items: [notification],
          pagination: {
            page: 1,
            perPage: 20,
            totalItems: 1,
            totalPages: 1,
          },
        },
      });
    vi.mocked(getUnreadNotificationCount)
      .mockReset()
      .mockResolvedValue({
        data: { count: 1 },
      });
    vi.mocked(markNotificationRead)
      .mockReset()
      .mockResolvedValue({
        data: { id: notification.id, readAt: new Date().toISOString() },
      });
    vi.mocked(markAllNotificationsRead)
      .mockReset()
      .mockResolvedValue({
        data: { updated: 1 },
      });
  });

  it("shows the unread badge, grouped chapters and updates the badge optimistically", async () => {
    wrapper(
      <>
        <NotificationBell />
        <NotificationsPage />
      </>,
    );

    expect(
      await screen.findByRole("link", { name: "Notifications, 1 non lue" }),
    ).toBeTruthy();
    expect(screen.getByText("3 nouveaux chapitres disponibles")).toBeTruthy();
    const row = screen.getByRole("link", { name: /Solo Leveling/ });
    expect(row.getAttribute("href")).toBe(
      "/series/solo-leveling?chapter=00000000-0000-4000-8000-000000000101",
    );

    fireEvent.click(row);
    await waitFor(() =>
      expect(vi.mocked(markNotificationRead).mock.calls[0]?.[0]).toBe(
        notification.id,
      ),
    );
    expect(screen.getByRole("link", { name: "Notifications" })).toBeTruthy();
  });

  it("marks every notification as read", async () => {
    wrapper(<NotificationsPage />);
    const button = await screen.findByRole("button", { name: /Tout lire/ });
    fireEvent.click(button);
    await waitFor(() =>
      expect(markAllNotificationsRead).toHaveBeenCalledOnce(),
    );
  });

  it("renders a quiet empty state", async () => {
    vi.mocked(getNotifications).mockResolvedValueOnce({
      data: {
        items: [],
        pagination: {
          page: 1,
          perPage: 20,
          totalItems: 0,
          totalPages: 0,
        },
      },
    });
    vi.mocked(getUnreadNotificationCount).mockResolvedValueOnce({
      data: { count: 0 },
    });
    wrapper(<NotificationsPage />);
    expect(
      await screen.findByText("Aucune notification pour le moment."),
    ).toBeTruthy();
  });
});
