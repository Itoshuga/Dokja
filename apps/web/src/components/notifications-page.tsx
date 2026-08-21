"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { CoverImage } from "@/components/cover-image";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  notificationKeys,
  type NotificationsResponse,
  type UnreadCountResponse,
} from "@/lib/api";
import { cn } from "@/lib/utils";

function relativeDate(value: string) {
  const elapsed = Date.now() - new Date(value).getTime();
  const minutes = Math.max(0, Math.floor(elapsed / 60_000));
  if (minutes < 1) return "À l’instant";
  if (minutes < 60) return `Il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Hier";
  if (days < 7) return `Il y a ${days} j`;
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
  }).format(new Date(value));
}

function chapterSummary(labels: readonly string[]) {
  if (labels.length === 0) return "Nouveau chapitre";
  if (labels.length === 1) return `Chapitre ${labels[0]}`;
  return `Chapitres ${labels[0]}–${labels.at(-1)}`;
}

export function NotificationsPage() {
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();
  const notifications = useQuery({
    queryKey: notificationKeys.list(page),
    queryFn: () => getNotifications(page),
    refetchOnWindowFocus: true,
  });
  const unread = useQuery({
    queryKey: notificationKeys.unreadCount,
    queryFn: getUnreadNotificationCount,
    refetchOnWindowFocus: true,
  });

  const markRead = useMutation({
    mutationFn: markNotificationRead,
    onMutate: async (notificationId) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: notificationKeys.list(page) }),
        queryClient.cancelQueries({ queryKey: notificationKeys.unreadCount }),
      ]);
      const previousList = queryClient.getQueryData<NotificationsResponse>(
        notificationKeys.list(page),
      );
      const previousCount = queryClient.getQueryData<UnreadCountResponse>(
        notificationKeys.unreadCount,
      );
      const wasUnread = previousList?.data.items.some(
        (item) => item.id === notificationId && item.readAt === null,
      );
      queryClient.setQueryData<NotificationsResponse>(
        notificationKeys.list(page),
        (cache) =>
          cache
            ? {
                ...cache,
                data: {
                  ...cache.data,
                  items: cache.data.items.map((item) =>
                    item.id === notificationId
                      ? {
                          ...item,
                          readAt: item.readAt ?? new Date().toISOString(),
                        }
                      : item,
                  ),
                },
              }
            : cache,
      );
      if (wasUnread) {
        queryClient.setQueryData<UnreadCountResponse>(
          notificationKeys.unreadCount,
          (cache) =>
            cache
              ? {
                  data: { count: Math.max(0, cache.data.count - 1) },
                }
              : cache,
        );
      }
      return { previousCount, previousList };
    },
    onError: (_error, _id, context) => {
      queryClient.setQueryData(
        notificationKeys.list(page),
        context?.previousList,
      );
      queryClient.setQueryData(
        notificationKeys.unreadCount,
        context?.previousCount,
      );
    },
  });

  const markAll = useMutation({
    mutationFn: markAllNotificationsRead,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: notificationKeys.all });
      const previousLists = queryClient.getQueriesData<NotificationsResponse>({
        queryKey: ["notifications", "list"],
      });
      const previousCount = queryClient.getQueryData<UnreadCountResponse>(
        notificationKeys.unreadCount,
      );
      const readAt = new Date().toISOString();
      queryClient.setQueriesData<NotificationsResponse>(
        { queryKey: ["notifications", "list"] },
        (cache) =>
          cache
            ? {
                ...cache,
                data: {
                  ...cache.data,
                  items: cache.data.items.map((item) => ({
                    ...item,
                    readAt: item.readAt ?? readAt,
                  })),
                },
              }
            : cache,
      );
      queryClient.setQueryData<UnreadCountResponse>(
        notificationKeys.unreadCount,
        { data: { count: 0 } },
      );
      return { previousCount, previousLists };
    },
    onError: (_error, _variables, context) => {
      for (const [key, data] of context?.previousLists ?? []) {
        queryClient.setQueryData(key, data);
      }
      queryClient.setQueryData(
        notificationKeys.unreadCount,
        context?.previousCount,
      );
    },
  });

  const items = notifications.data?.data.items ?? [];
  const pagination = notifications.data?.data.pagination;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
            Activité
          </p>
          <h1 className="mt-2 text-[2rem] font-bold tracking-[-0.04em] sm:text-4xl">
            Notifications
          </h1>
        </div>
        {items.length > 0 ? (
          <Button
            disabled={(unread.data?.data.count ?? 0) === 0 || markAll.isPending}
            onClick={() => markAll.mutate()}
            size="sm"
            variant="ghost"
          >
            <CheckCheck aria-hidden="true" className="size-4" />
            Tout lire
          </Button>
        ) : null}
      </div>

      {notifications.isPending ? (
        <div
          className="mt-8 space-y-3"
          aria-label="Chargement des notifications"
        >
          {Array.from({ length: 4 }, (_, index) => (
            <div className="flex gap-3 border-b py-4" key={index}>
              <Skeleton className="h-20 w-14 shrink-0 rounded-lg" />
              <div className="flex-1 space-y-2 py-1">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-3 w-20" />
              </div>
            </div>
          ))}
        </div>
      ) : notifications.isError ? (
        <div
          className="mt-10 rounded-2xl bg-rose-50 px-5 py-8 text-center text-rose-800"
          role="alert"
        >
          <p className="font-semibold">Les notifications sont indisponibles.</p>
          <Button
            className="mt-4"
            onClick={() => void notifications.refetch()}
            variant="outline"
          >
            Réessayer
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-12 flex flex-col items-center text-center">
          <span className="grid size-14 place-items-center rounded-full bg-muted text-muted-foreground">
            <Bell aria-hidden="true" className="size-6" />
          </span>
          <h2 className="mt-4 font-bold">
            Aucune notification pour le moment.
          </h2>
          <p className="mt-2 max-w-sm text-sm text-muted-foreground">
            Les nouveaux chapitres des séries suivies apparaîtront ici.
          </p>
        </div>
      ) : (
        <ul className="mt-7 divide-y border-y">
          {items.map((item) => {
            const labels = item.chapters.map((chapter) => chapter.numberLabel);
            const chapterId = item.chapters[0]?.id;
            const href = item.series.id
              ? `/series/${item.series.slug}${chapterId ? `?chapter=${chapterId}` : ""}`
              : "/notifications";
            return (
              <li key={item.id}>
                <Link
                  className={cn(
                    "relative flex min-h-24 gap-3 px-2 py-4 transition-colors hover:bg-muted/60 sm:gap-4 sm:px-3",
                    item.readAt === null && "bg-primary/[0.035]",
                  )}
                  href={href}
                  onClick={() => {
                    if (item.readAt === null) markRead.mutate(item.id);
                  }}
                >
                  {item.readAt === null ? (
                    <span className="absolute left-0 top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-primary" />
                  ) : null}
                  <CoverImage
                    alt=""
                    className="h-20 w-14 shrink-0 rounded-lg"
                    sizes="56px"
                    src={item.series.coverUrl}
                  />
                  <div className="min-w-0 flex-1 self-center">
                    <p
                      className={cn(
                        "truncate text-sm",
                        item.readAt === null ? "font-bold" : "font-semibold",
                      )}
                    >
                      {item.series.title}
                    </p>
                    <p className="mt-1 text-sm text-foreground">
                      {labels.length > 1
                        ? `${labels.length} nouveaux chapitres disponibles`
                        : "Nouveau chapitre disponible"}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      <span>{chapterSummary(labels)}</span>
                      <span aria-hidden="true">·</span>
                      <time dateTime={item.createdAt}>
                        {relativeDate(item.createdAt)}
                      </time>
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {pagination && pagination.totalPages > 1 ? (
        <nav
          aria-label="Pagination des notifications"
          className="mt-6 flex items-center justify-between"
        >
          <Button
            disabled={page <= 1}
            onClick={() => setPage((value) => value - 1)}
            variant="outline"
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
            Précédent
          </Button>
          <span className="text-xs font-semibold text-muted-foreground">
            {page} / {pagination.totalPages}
          </span>
          <Button
            disabled={page >= pagination.totalPages}
            onClick={() => setPage((value) => value + 1)}
            variant="outline"
          >
            Suivant
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
