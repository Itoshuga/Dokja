"use client";

import type { InfiniteData } from "@tanstack/react-query";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ArrowRight,
  Bell,
  BellOff,
  Compass,
  Library,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { CoverImage } from "@/components/cover-image";
import { LibraryStatusSheet } from "@/components/library-status-sheet";
import { ProgressBar } from "@/components/progress-bar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  activityKeys,
  getLibrary,
  homeKeys,
  queryKeys,
  removeFromLibrary,
  setNewChapterNotifications,
  updateLibraryStatus,
  type LibraryItem,
  type LibraryListParams,
  type LibraryResponse,
  type LibrarySort,
  type LibraryStatus,
} from "@/lib/api";
import { libraryStatusLabel, statusLabel, typeLabel } from "@/lib/labels";
import { cn } from "@/lib/utils";

type LibraryFilter = "ALL" | LibraryStatus;
type LibraryCache = InfiniteData<LibraryResponse, number>;

const filters: readonly { value: LibraryFilter; label: string }[] = [
  { value: "ALL", label: "Tout" },
  { value: "READING", label: "En cours" },
  { value: "PLANNED", label: "À lire" },
  { value: "PAUSED", label: "En pause" },
  { value: "COMPLETED", label: "Terminées" },
  { value: "DROPPED", label: "Abandonnées" },
];

const sortOptions: readonly { value: LibrarySort; label: string }[] = [
  { value: "RECENTLY_READ", label: "Lecture récente" },
  { value: "RECENTLY_UPDATED", label: "Chapitres récents" },
  { value: "RECENTLY_ADDED", label: "Ajout récent" },
  { value: "TITLE", label: "Titre" },
  { value: "PROGRESS", label: "Progression" },
];

function validFilter(value: string | null): LibraryFilter {
  const normalized = value?.toUpperCase();
  return filters.some((filter) => filter.value === normalized)
    ? (normalized as LibraryFilter)
    : "READING";
}

function validSort(value: string | null): LibrarySort {
  const normalized = value?.toUpperCase();
  return sortOptions.some((option) => option.value === normalized)
    ? (normalized as LibrarySort)
    : "RECENTLY_READ";
}

function mutateStatusCache(
  cache: LibraryCache | undefined,
  seriesId: string,
  nextStatus: LibraryStatus,
  activeFilter: LibraryFilter,
) {
  if (!cache) return cache;
  const original = cache.pages
    .flatMap((page) => [...page.data.items, ...page.data.continueReading])
    .find((item) => item.series.id === seriesId);
  if (!original || original.status === nextStatus) return cache;
  const updated: LibraryItem = {
    ...original,
    status: nextStatus,
    notifyNewChapters: nextStatus === "READING",
    updatedAt: new Date().toISOString(),
  };

  return {
    ...cache,
    pages: cache.pages.map((page) => {
      const counts = { ...page.data.counts };
      counts[original.status] = Math.max(0, counts[original.status] - 1);
      counts[nextStatus] += 1;
      const keepInList = activeFilter === "ALL" || activeFilter === nextStatus;
      const items = page.data.items.flatMap((item) => {
        if (item.series.id !== seriesId) return [item];
        return keepInList ? [updated] : [];
      });
      const withoutContinue = page.data.continueReading.filter(
        (item) => item.series.id !== seriesId,
      );
      const continueReading =
        nextStatus === "READING" && updated.progress.nextChapter
          ? [updated, ...withoutContinue].slice(0, 4)
          : withoutContinue;
      const removedFromPage = page.data.items.length - items.length;
      return {
        ...page,
        data: {
          ...page.data,
          items,
          continueReading,
          counts,
          pagination: {
            ...page.data.pagination,
            totalItems: Math.max(
              0,
              page.data.pagination.totalItems - removedFromPage,
            ),
          },
        },
      };
    }),
  };
}

function mutatePreferenceCache(
  cache: LibraryCache | undefined,
  seriesId: string,
  enabled: boolean,
) {
  if (!cache) return cache;
  const patch = (item: LibraryItem) =>
    item.series.id === seriesId
      ? { ...item, notifyNewChapters: enabled }
      : item;
  return {
    ...cache,
    pages: cache.pages.map((page) => ({
      ...page,
      data: {
        ...page.data,
        items: page.data.items.map(patch),
        continueReading: page.data.continueReading.map(patch),
      },
    })),
  };
}

function removeFromCache(cache: LibraryCache | undefined, seriesId: string) {
  if (!cache) return cache;
  const original = cache.pages
    .flatMap((page) => page.data.items)
    .find((item) => item.series.id === seriesId);
  if (!original) return cache;
  return {
    ...cache,
    pages: cache.pages.map((page) => {
      const items = page.data.items.filter(
        (item) => item.series.id !== seriesId,
      );
      const counts = { ...page.data.counts };
      counts.ALL = Math.max(0, counts.ALL - 1);
      counts[original.status] = Math.max(0, counts[original.status] - 1);
      return {
        ...page,
        data: {
          ...page.data,
          items,
          continueReading: page.data.continueReading.filter(
            (item) => item.series.id !== seriesId,
          ),
          counts,
          pagination: {
            ...page.data.pagination,
            totalItems: Math.max(
              0,
              page.data.pagination.totalItems -
                (page.data.items.length - items.length),
            ),
          },
        },
      };
    }),
  };
}

export function LibraryPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<LibraryFilter>(() => {
    if (typeof window === "undefined") return "READING";
    return validFilter(
      new URLSearchParams(window.location.search).get("status"),
    );
  });
  const [sort, setSort] = useState<LibrarySort>(() => {
    if (typeof window === "undefined") return "RECENTLY_READ";
    return validSort(new URLSearchParams(window.location.search).get("sort"));
  });
  const [query, setQuery] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("q") ?? "";
  });
  const debouncedQuery = useDebouncedValue(query, 250);
  const params = useMemo<LibraryListParams>(
    () => ({ status: filter, query: debouncedQuery, sort }),
    [debouncedQuery, filter, sort],
  );
  const libraryQueryKey = useMemo(
    () => queryKeys.libraryList(params),
    [params],
  );

  useEffect(() => {
    const search = new URLSearchParams();
    search.set("status", filter.toLowerCase());
    if (query.trim()) search.set("q", query.trim());
    if (sort !== "RECENTLY_READ") search.set("sort", sort.toLowerCase());
    window.history.replaceState(null, "", `/library?${search.toString()}`);
  }, [filter, query, sort]);

  const library = useInfiniteQuery({
    queryKey: libraryQueryKey,
    queryFn: ({ pageParam }) => getLibrary(params, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.data.pagination.page < last.data.pagination.totalPages
        ? last.data.pagination.page + 1
        : undefined,
    staleTime: 45_000,
  });
  const items = library.data?.pages.flatMap((page) => page.data.items) ?? [];
  const summary = library.data?.pages[0]?.data;
  const continueReading = summary?.continueReading ?? [];

  const statusMutation = useMutation({
    mutationFn: ({
      seriesId,
      status,
    }: {
      seriesId: string;
      status: LibraryStatus;
    }) => updateLibraryStatus(seriesId, status),
    onMutate: async ({ seriesId, status }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.library });
      const previous = queryClient.getQueryData<LibraryCache>(libraryQueryKey);
      queryClient.setQueryData(
        libraryQueryKey,
        mutateStatusCache(previous, seriesId, status, filter),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      queryClient.setQueryData(libraryQueryKey, context?.previous);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.library });
      void queryClient.invalidateQueries({ queryKey: queryKeys.seriesRoot });
      void queryClient.invalidateQueries({ queryKey: homeKeys.all });
      void queryClient.invalidateQueries({ queryKey: activityKeys.all });
    },
  });
  const preferenceMutation = useMutation({
    mutationFn: ({
      seriesId,
      enabled,
    }: {
      seriesId: string;
      enabled: boolean;
    }) => setNewChapterNotifications(seriesId, enabled),
    onMutate: async ({ seriesId, enabled }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.library });
      const previous = queryClient.getQueryData<LibraryCache>(libraryQueryKey);
      queryClient.setQueryData(
        libraryQueryKey,
        mutatePreferenceCache(previous, seriesId, enabled),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      queryClient.setQueryData(libraryQueryKey, context?.previous);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.library });
      void queryClient.invalidateQueries({ queryKey: homeKeys.all });
      void queryClient.invalidateQueries({ queryKey: activityKeys.all });
    },
  });
  const removeMutation = useMutation({
    mutationFn: (seriesId: string) => removeFromLibrary(seriesId),
    onMutate: async (seriesId) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.library });
      const previous = queryClient.getQueryData<LibraryCache>(libraryQueryKey);
      queryClient.setQueryData(
        libraryQueryKey,
        removeFromCache(previous, seriesId),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      queryClient.setQueryData(libraryQueryKey, context?.previous);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.library });
      void queryClient.invalidateQueries({ queryKey: queryKeys.seriesRoot });
      void queryClient.invalidateQueries({ queryKey: homeKeys.all });
      void queryClient.invalidateQueries({ queryKey: activityKeys.all });
    },
  });

  const changeFilter = (value: LibraryFilter) => {
    setFilter(value);
    if (value === "READING") setSort("RECENTLY_READ");
    if (value === "PLANNED") setSort("RECENTLY_ADDED");
    if (value === "ALL") setSort("RECENTLY_UPDATED");
  };

  return (
    <div>
      <header className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
            Vos lectures
          </p>
          <h1 className="mt-2 text-[2rem] font-bold tracking-[-0.04em] sm:text-4xl">
            Bibliothèque
          </h1>
        </div>
        {summary?.counts.ALL ? (
          <p className="pb-1 text-sm font-medium text-muted-foreground">
            {summary.counts.ALL} série{summary.counts.ALL > 1 ? "s" : ""}
          </p>
        ) : null}
      </header>

      {library.isPending ? (
        <LibraryLoading />
      ) : library.isError ? (
        <LibraryError onRetry={() => void library.refetch()} />
      ) : !summary || summary.counts.ALL === 0 ? (
        <LibraryEmpty />
      ) : (
        <>
          {continueReading.length ? (
            <section className="mt-9" aria-labelledby="continue-title">
              <div className="flex items-baseline justify-between gap-4">
                <h2
                  className="text-lg font-bold tracking-[-0.025em]"
                  id="continue-title"
                >
                  Reprendre la lecture
                </h2>
                <span className="text-xs font-medium text-muted-foreground">
                  Premier chapitre non lu
                </span>
              </div>
              <ul className="scrollbar-none -mx-4 mt-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 min-[390px]:-mx-5 min-[390px]:px-5 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 xl:grid-cols-4">
                {continueReading.map((item) => (
                  <li
                    className="min-w-[82%] snap-start sm:min-w-[21rem] md:min-w-0"
                    key={item.entryId}
                  >
                    <ContinueReadingItem item={item} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="mt-9" aria-labelledby="library-series-title">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2
                  className="text-lg font-bold tracking-[-0.025em]"
                  id="library-series-title"
                >
                  {filters.find((item) => item.value === filter)?.label}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {summary.pagination.totalItems} résultat
                  {summary.pagination.totalItems > 1 ? "s" : ""}
                </p>
              </div>
              <label className="relative shrink-0">
                <span className="sr-only">Trier la bibliothèque</span>
                <SlidersHorizontal
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                />
                <select
                  className="h-10 appearance-none rounded-xl border bg-background pl-8 pr-3 text-xs font-semibold"
                  onChange={(event) =>
                    setSort(event.target.value as LibrarySort)
                  }
                  value={sort}
                >
                  {sortOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="relative mt-4 max-w-md">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <label className="sr-only" htmlFor="library-search">
                Rechercher dans votre bibliothèque
              </label>
              <input
                autoComplete="off"
                className="h-11 w-full rounded-xl border bg-card pl-10 pr-10 text-sm outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10"
                id="library-search"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setQuery("");
                }}
                placeholder="Rechercher dans ce statut"
                type="search"
                value={query}
              />
              {query ? (
                <button
                  aria-label="Effacer la recherche"
                  className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
                  onClick={() => setQuery("")}
                  type="button"
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              ) : null}
            </div>

            <div className="scrollbar-none -mx-4 mt-3 overflow-x-auto px-4 min-[390px]:-mx-5 min-[390px]:px-5 md:mx-0 md:px-0">
              <div
                className="flex w-max gap-1"
                role="group"
                aria-label="Filtrer la bibliothèque"
              >
                {filters.map((item) => (
                  <button
                    aria-pressed={filter === item.value}
                    className={cn(
                      "min-h-10 rounded-full px-3.5 text-sm font-semibold transition-colors",
                      filter === item.value
                        ? "bg-foreground text-background"
                        : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                    )}
                    key={item.value}
                    onClick={() => changeFilter(item.value)}
                    type="button"
                  >
                    {item.label}
                    <span
                      className={cn(
                        "ml-1.5 text-xs",
                        filter === item.value
                          ? "text-background/70"
                          : "text-muted-foreground/75",
                      )}
                    >
                      {summary.counts[item.value]}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {items.length ? (
              <ul className="mt-4 grid gap-x-8 md:grid-cols-2">
                {items.map((item) => (
                  <li className="border-b" key={item.entryId}>
                    <LibrarySeriesItem
                      hideStatus={filter !== "ALL"}
                      item={item}
                      mutationPending={
                        statusMutation.isPending ||
                        preferenceMutation.isPending ||
                        removeMutation.isPending
                      }
                      onNotificationChange={(enabled) =>
                        preferenceMutation.mutate({
                          seriesId: item.series.id,
                          enabled,
                        })
                      }
                      onRemove={() => removeMutation.mutate(item.series.id)}
                      onStatusChange={(status) =>
                        statusMutation.mutate({
                          seriesId: item.series.id,
                          status,
                        })
                      }
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <StatusEmpty filter={filter} hasQuery={Boolean(query.trim())} />
            )}

            {library.hasNextPage ? (
              <Button
                className="mt-5 h-11 w-full rounded-xl"
                disabled={library.isFetchingNextPage}
                onClick={() => void library.fetchNextPage()}
                variant="outline"
              >
                {library.isFetchingNextPage
                  ? "Chargement…"
                  : `Afficher plus (${items.length} / ${summary.pagination.totalItems})`}
              </Button>
            ) : null}
          </section>
        </>
      )}
    </div>
  );
}

function ContinueReadingItem({ item }: { item: LibraryItem }) {
  const next = item.progress.nextChapter;
  if (!next) return null;
  return (
    <Link
      className="group flex h-full gap-3 rounded-2xl bg-card p-3 ring-1 ring-border/80 transition hover:ring-primary/35 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15"
      href={`/series/${item.series.slug}?chapter=${encodeURIComponent(next.id)}#chapters`}
    >
      <CoverImage
        alt={`Couverture de ${item.series.title}`}
        className="h-[6.75rem] w-[4.5rem] shrink-0 rounded-xl"
        sizes="72px"
        src={item.series.coverUrl}
      />
      <span className="flex min-w-0 flex-1 flex-col py-0.5">
        <span className="line-clamp-2 text-sm font-bold leading-5">
          {item.series.title}
        </span>
        <span className="mt-1 text-xs text-muted-foreground">
          {item.progress.read} / {item.progress.total} lus · {item.remaining} à
          lire
        </span>
        <ProgressBar className="mt-2" value={item.progress.percentage} />
        <span className="mt-auto flex items-center justify-between gap-2 text-sm font-bold text-primary">
          <span className="truncate">
            {item.progress.read === 0 ? "Commencer" : "Continuer"} · Chapitre{" "}
            {next.numberLabel}
          </span>
          <ArrowRight
            aria-hidden="true"
            className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
          />
        </span>
      </span>
    </Link>
  );
}

function LibrarySeriesItem({
  hideStatus,
  item,
  mutationPending,
  onNotificationChange,
  onRemove,
  onStatusChange,
}: {
  hideStatus: boolean;
  item: LibraryItem;
  mutationPending: boolean;
  onNotificationChange: (enabled: boolean) => void;
  onRemove: () => void;
  onStatusChange: (status: LibraryStatus) => void;
}) {
  const next = item.progress.nextChapter;
  const secondary =
    item.status === "PLANNED"
      ? `${item.progress.total} chapitre${item.progress.total > 1 ? "s" : ""} disponible${item.progress.total > 1 ? "s" : ""}`
      : next
        ? `Chapitre ${next.numberLabel} · ${item.remaining} restant${item.remaining > 1 ? "s" : ""}`
        : item.progress.total === 0
          ? "Aucun chapitre disponible"
          : "À jour";
  return (
    <article className="flex min-h-[8rem] gap-3 py-3.5">
      <Link
        className="shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15"
        href={`/series/${item.series.slug}`}
      >
        <CoverImage
          alt={`Couverture de ${item.series.title}`}
          className="h-24 w-16 rounded-lg"
          sizes="64px"
          src={item.series.coverUrl}
        />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col py-0.5">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <Link
              className="line-clamp-2 text-sm font-bold leading-5 hover:text-primary focus-visible:outline-none focus-visible:text-primary"
              href={`/series/${item.series.slug}`}
            >
              {item.series.title}
            </Link>
            <p className="mt-1 text-xs text-muted-foreground">
              {typeLabel(item.series.type)} · {statusLabel(item.series.status)}
              {!hideStatus ? ` · ${libraryStatusLabel(item.status)}` : ""}
            </p>
          </div>
          <LibraryStatusSheet
            compact
            currentStatus={item.status}
            disabled={mutationPending}
            onRemove={onRemove}
            onStatusChange={onStatusChange}
          />
        </div>
        <div className="mt-auto">
          <div className="flex items-center justify-between gap-3 text-xs font-semibold">
            <span>
              {item.progress.read} / {item.progress.total}
            </span>
            <span
              className={cn(
                "truncate text-muted-foreground",
                item.isUpToDate && "text-emerald-700",
              )}
            >
              {secondary}
            </span>
          </div>
          <ProgressBar className="mt-2" value={item.progress.percentage} />
        </div>
      </div>
      <button
        aria-label={`${item.notifyNewChapters ? "Désactiver" : "Activer"} les alertes pour ${item.series.title}`}
        className="mt-auto grid size-10 shrink-0 place-items-center rounded-xl text-muted-foreground transition hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15"
        disabled={mutationPending}
        onClick={() => onNotificationChange(!item.notifyNewChapters)}
        type="button"
      >
        {item.notifyNewChapters ? (
          <Bell aria-hidden="true" className="size-4" />
        ) : (
          <BellOff aria-hidden="true" className="size-4" />
        )}
      </button>
    </article>
  );
}

function StatusEmpty({
  filter,
  hasQuery,
}: {
  filter: LibraryFilter;
  hasQuery: boolean;
}) {
  const label = filters
    .find((item) => item.value === filter)
    ?.label.toLowerCase();
  return (
    <div className="mt-8 py-8 text-center">
      <p className="font-semibold">
        {hasQuery ? "Aucune série trouvée" : `Aucune série ${label}`}
      </p>
      <p className="mt-1.5 text-sm text-muted-foreground">
        {hasQuery
          ? "Essayez une autre recherche dans ce statut."
          : filter === "PLANNED" || filter === "READING"
            ? "Explorez le catalogue pour enrichir votre bibliothèque."
            : "Les séries auxquelles vous attribuerez ce statut apparaîtront ici."}
      </p>
      {!hasQuery && (filter === "PLANNED" || filter === "READING") ? (
        <Button asChild className="mt-5 h-10 rounded-xl" variant="outline">
          <Link href="/explore">Explorer</Link>
        </Button>
      ) : null}
    </div>
  );
}

function LibraryEmpty() {
  return (
    <div className="mx-auto mt-12 max-w-md py-8 text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-secondary text-primary">
        <Library aria-hidden="true" className="size-6" />
      </span>
      <h2 className="mt-5 text-xl font-bold">Votre bibliothèque est vide</h2>
      <p className="mx-auto mt-2 max-w-sm leading-7 text-muted-foreground">
        Ajoutez une série à lire, puis commencez un chapitre quand vous êtes
        prêt.
      </p>
      <Button asChild className="mt-6 h-11 rounded-xl">
        <Link href="/explore">
          <Compass aria-hidden="true" className="size-4" />
          Explorer le catalogue
        </Link>
      </Button>
    </div>
  );
}

function LibraryError({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      className="mt-8 max-w-xl rounded-2xl bg-rose-50 px-5 py-6 text-rose-800"
      role="alert"
    >
      <p className="font-semibold">Impossible de charger vos lectures.</p>
      <p className="mt-1.5 text-sm">
        Votre progression n’est pas affectée. Réessayez dans un instant.
      </p>
      <Button className="mt-4" onClick={onRetry} variant="outline">
        Réessayer
      </Button>
    </div>
  );
}

function LibraryLoading() {
  return (
    <div className="mt-9" aria-label="Bibliothèque en cours de chargement">
      <Skeleton className="h-5 w-44" />
      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div className="flex gap-3 rounded-2xl border bg-card p-3" key={item}>
            <Skeleton className="h-[6.75rem] w-[4.5rem] shrink-0 rounded-xl" />
            <div className="flex-1 py-1">
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="mt-3 h-3 w-1/2" />
              <Skeleton className="mt-8 h-1.5 w-full" />
              <Skeleton className="mt-3 h-4 w-2/3" />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-10 grid gap-x-8 md:grid-cols-2">
        {[0, 1, 2, 3].map((item) => (
          <div className="flex gap-3 border-b py-3.5" key={item}>
            <Skeleton className="h-24 w-16 shrink-0 rounded-lg" />
            <div className="flex-1 py-1">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="mt-3 h-3 w-1/2" />
              <Skeleton className="mt-8 h-1.5 w-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
