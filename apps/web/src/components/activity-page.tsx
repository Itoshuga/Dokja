"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowRight, Check, Clock3, Compass, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";

import { CoverImage } from "@/components/cover-image";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  activityKeys,
  getActivity,
  type ActivityItem,
  type ActivityListParams,
  type ActivityScope,
  type ActivityType,
} from "@/lib/api";
import { typeLabel } from "@/lib/labels";
import { cn } from "@/lib/utils";

const activityTypes: readonly Readonly<{
  value: ActivityType;
  label: string;
}>[] = [
  { value: "ALL", label: "Tout" },
  { value: "MANGA", label: "Manga" },
  { value: "MANHWA", label: "Manhwa" },
  { value: "MANHUA", label: "Manhua" },
];

function localDateKey(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function itemDateKey(item: ActivityItem) {
  return item.dateSource === "PUBLISHED"
    ? item.activityAt.slice(0, 10)
    : localDateKey(new Date(item.activityAt));
}

function dayNumber(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1) / 86_400_000;
}

function groupLabel(key: string, now: Date) {
  const difference = dayNumber(localDateKey(now)) - dayNumber(key);
  if (difference === 0) return "Aujourd’hui";
  if (difference === 1) return "Hier";
  if (difference > 1 && difference < 7) {
    const [year, month, day] = key.split("-").map(Number);
    const label = new Intl.DateTimeFormat("fr-FR", {
      weekday: "long",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1)));
    return label.charAt(0).toUpperCase() + label.slice(1);
  }
  return "Plus tôt";
}

export function groupActivityItems(
  items: readonly ActivityItem[],
  now = new Date(),
) {
  const groups = new Map<string, ActivityItem[]>();
  for (const item of items) {
    const key = groupLabel(itemDateKey(item), now);
    const values = groups.get(key) ?? [];
    values.push(item);
    groups.set(key, values);
  }
  return [...groups].map(([label, values]) => ({ label, items: values }));
}

function relativeDetection(value: string) {
  const elapsed = new Date(value).getTime() - Date.now();
  const formatter = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });
  const minutes = Math.round(elapsed / 60_000);
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute");
  const hours = Math.round(elapsed / 3_600_000);
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour");
  return formatter.format(Math.round(elapsed / 86_400_000), "day");
}

function chapterSummary(chapters: ActivityItem["chapters"]) {
  const first = chapters[0]?.numberLabel;
  const last = chapters.at(-1)?.numberLabel;
  if (!first) return "Nouveau chapitre";
  if (chapters.length === 1 || !last) return `Chapitre ${first}`;
  return `Chapitres ${first}–${last}`;
}

function activityHref(params: ActivityListParams) {
  const search = new URLSearchParams({ scope: params.scope });
  if (params.type !== "ALL") search.set("type", params.type);
  return `/activity?${search.toString()}`;
}

function ActivityTimeline({
  items,
  scope,
}: {
  items: readonly ActivityItem[];
  scope: ActivityScope;
}) {
  const groups = groupActivityItems(items);
  return (
    <div className="mt-7 space-y-9">
      {groups.map((group) => (
        <section aria-labelledby={`activity-${group.label}`} key={group.label}>
          <div className="flex items-center gap-3">
            <h2
              className="shrink-0 text-sm font-bold uppercase tracking-[0.12em] text-foreground"
              id={`activity-${group.label}`}
            >
              {group.label}
            </h2>
            <span aria-hidden="true" className="h-px flex-1 bg-border" />
          </div>
          <ul className="mt-2 divide-y border-b">
            {group.items.map((item) => {
              const chapter =
                item.chapters.find(({ read }) => read === false) ??
                item.chapters[0];
              const href = chapter
                ? `/series/${item.series.slug}?chapter=${encodeURIComponent(chapter.id)}#chapters`
                : `/series/${item.series.slug}`;
              return (
                <li key={item.id}>
                  <Link
                    aria-label={`${item.series.title}, ${chapterSummary(item.chapters)}`}
                    className="group flex min-h-28 items-center gap-3 py-3 transition-colors hover:bg-muted/45 sm:gap-4 sm:px-2"
                    href={href}
                  >
                    <CoverImage
                      alt=""
                      className="h-20 w-14 shrink-0 rounded-lg"
                      sizes="56px"
                      src={item.series.coverUrl}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-2">
                        <p className="line-clamp-2 flex-1 text-sm font-bold leading-5 group-hover:text-primary sm:text-base">
                          {item.series.title}
                        </p>
                        {scope === "following" && item.allRead ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[0.6875rem] font-bold text-emerald-800">
                            <Check aria-hidden="true" className="size-3" />
                            Lu
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-sm font-semibold text-foreground">
                        {chapterSummary(item.chapters)}
                      </p>
                      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        <span>{typeLabel(item.series.type)}</span>
                        <span aria-hidden="true">·</span>
                        {item.dateSource === "PUBLISHED" ? (
                          <span>Date de publication</span>
                        ) : (
                          <time dateTime={item.activityAt}>
                            Détecté {relativeDetection(item.activityAt)}
                          </time>
                        )}
                      </p>
                    </div>
                    <ArrowRight
                      aria-hidden="true"
                      className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function ActivityPage() {
  const searchParams = useSearchParams();
  const scope: ActivityScope =
    searchParams.get("scope") === "all" ? "all" : "following";
  const rawType = searchParams.get("type");
  const type: ActivityType = ["MANGA", "MANHWA", "MANHUA"].includes(
    rawType ?? "",
  )
    ? (rawType as ActivityType)
    : "ALL";
  const params = useMemo(() => ({ scope, type }), [scope, type]);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const activity = useInfiniteQuery({
    queryKey: activityKeys.list(params),
    queryFn: ({ pageParam }) => getActivity(params, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.data.nextCursor ?? undefined,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || !activity.hasNextPage || !globalThis.IntersectionObserver) {
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && !activity.isFetchingNextPage) {
        void activity.fetchNextPage();
      }
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [activity]);

  const items = useMemo(() => {
    const seen = new Set<string>();
    return (activity.data?.pages ?? []).flatMap((page) =>
      page.data.items.filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      }),
    );
  }, [activity.data]);

  return (
    <div className="mx-auto max-w-4xl">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
          Catalogue
        </p>
        <h1 className="mt-2 text-[2rem] font-bold tracking-[-0.04em] sm:text-4xl">
          Activité
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
          Les chapitres réellement publiés ou détectés récemment.
        </p>
      </header>

      <nav
        aria-label="Périmètre de l’activité"
        className="mt-6 grid grid-cols-2 rounded-xl bg-secondary p-1"
        role="tablist"
      >
        {(
          [
            ["following", "Pour vous"],
            ["all", "Tout le catalogue"],
          ] as const
        ).map(([value, label]) => {
          const active = scope === value;
          return (
            <Link
              aria-selected={active}
              className={cn(
                "flex min-h-10 items-center justify-center rounded-lg px-3 text-sm font-bold outline-none transition focus-visible:ring-2 focus-visible:ring-primary",
                active
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
              href={activityHref({ scope: value, type })}
              key={value}
              role="tab"
            >
              {label}
            </Link>
          );
        })}
      </nav>

      <nav
        aria-label="Filtrer par type"
        className="scrollbar-none -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 min-[390px]:-mx-5 min-[390px]:px-5 sm:mx-0 sm:px-0"
      >
        {activityTypes.map((filter) => {
          const active = type === filter.value;
          return (
            <Link
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-9 shrink-0 items-center rounded-full border px-4 text-sm font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-primary",
                active
                  ? "border-foreground bg-foreground text-background"
                  : "bg-card text-muted-foreground hover:text-foreground",
              )}
              href={activityHref({ scope, type: filter.value })}
              key={filter.value}
            >
              {filter.label}
            </Link>
          );
        })}
      </nav>

      {activity.isPending ? (
        <ActivityLoading />
      ) : activity.isError ? (
        <div
          className="mt-10 rounded-2xl bg-rose-50 px-5 py-8 text-center text-rose-800"
          role="alert"
        >
          <RefreshCw aria-hidden="true" className="mx-auto size-6" />
          <h2 className="mt-3 font-bold">Activité indisponible</h2>
          <p className="mt-1.5 text-sm">
            Nous n’avons pas pu charger les sorties récentes.
          </p>
          <Button
            className="mt-4"
            onClick={() => void activity.refetch()}
            variant="outline"
          >
            Réessayer
          </Button>
        </div>
      ) : items.length === 0 ? (
        <ActivityEmpty scope={scope} />
      ) : (
        <>
          <ActivityTimeline items={items} scope={scope} />
          {activity.hasNextPage ? (
            <div className="mt-7 text-center" ref={loadMoreRef}>
              <Button
                disabled={activity.isFetchingNextPage}
                onClick={() => void activity.fetchNextPage()}
                variant="outline"
              >
                {activity.isFetchingNextPage ? "Chargement…" : "Afficher plus"}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function ActivityEmpty({ scope }: { scope: ActivityScope }) {
  return (
    <section className="mt-12 rounded-2xl bg-secondary/65 px-5 py-10 text-center">
      <span className="mx-auto grid size-12 place-items-center rounded-full bg-card text-primary">
        {scope === "following" ? (
          <Compass aria-hidden="true" className="size-5" />
        ) : (
          <Clock3 aria-hidden="true" className="size-5" />
        )}
      </span>
      <h2 className="mt-4 font-bold">
        {scope === "following"
          ? "Aucune sortie récente dans votre bibliothèque"
          : "Aucune sortie récente pour le moment"}
      </h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        {scope === "following"
          ? "Ajoutez ou reprenez une série pour retrouver ici ses prochains chapitres."
          : "Les prochaines découvertes du catalogue apparaîtront ici."}
      </p>
      {scope === "following" ? (
        <Button asChild className="mt-5">
          <Link href="/explore">Explorer les séries</Link>
        </Button>
      ) : null}
    </section>
  );
}

function ActivityLoading() {
  return (
    <div
      aria-label="Activité en cours de chargement"
      className="mt-8"
      role="status"
    >
      {[0, 1, 2, 3].map((item) => (
        <div
          className="flex min-h-28 items-center gap-3 border-b py-3"
          key={item}
        >
          <Skeleton className="h-20 w-14 shrink-0 rounded-lg" />
          <div className="flex-1">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="mt-3 h-4 w-28" />
            <Skeleton className="mt-3 h-3 w-40" />
          </div>
        </div>
      ))}
    </div>
  );
}
