"use client";

import { useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import Link from "next/link";

import { getUnreadNotificationCount, notificationKeys } from "@/lib/api";

export function NotificationBell() {
  const unread = useQuery({
    queryKey: notificationKeys.unreadCount,
    queryFn: getUnreadNotificationCount,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });
  const count = unread.data?.data.count ?? 0;

  return (
    <Link
      aria-label={
        count > 0
          ? `Notifications, ${count} non lue${count > 1 ? "s" : ""}`
          : "Notifications"
      }
      className="relative grid size-11 place-items-center rounded-xl border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      href="/notifications"
    >
      <Bell aria-hidden="true" className="size-5" />
      {count > 0 ? (
        <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[0.625rem] font-bold leading-5 text-primary-foreground">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}
