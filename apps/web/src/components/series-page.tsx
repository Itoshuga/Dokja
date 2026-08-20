"use client";

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ArrowLeft,
  BookCheck,
  Check,
  ChevronDown,
  Circle,
  Library,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { CoverImage } from "@/components/cover-image";
import { ProgressBar } from "@/components/progress-bar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  addToLibrary,
  getSeries,
  queryKeys,
  readThrough,
  removeFromLibrary,
  setChapterProgress,
} from "@/lib/api";
import { statusLabel, typeLabel } from "@/lib/labels";
import {
  readThroughInCache,
  replaceSeriesProgress,
  setLibraryState,
  toggleChapterInCache,
  type SeriesCache,
} from "@/lib/series-cache";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export function SeriesPage({ slug }: { slug: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<string | null>(null);
  const session = useQuery({
    queryKey: ["auth", "session"],
    queryFn: async () => (await createClient().auth.getSession()).data.session,
    staleTime: 60_000,
  });
  const detail = useInfiniteQuery({
    queryKey: queryKeys.series(slug),
    queryFn: ({ pageParam }) => getSeries(slug, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.data.pagination.page < last.data.pagination.totalPages
        ? last.data.pagination.page + 1
        : undefined,
  });

  const requireAuth = () => {
    if (session.data) return true;
    router.push(`/login?next=${encodeURIComponent(`/series/${slug}`)}`);
    return false;
  };

  const libraryMutation = useMutation({
    mutationFn: async (inLibrary: boolean) => {
      const first = detail.data?.pages[0]?.data;
      if (!first) throw new Error("Série indisponible");
      return inLibrary
        ? addToLibrary(first.series.id)
        : removeFromLibrary(first.series.id);
    },
    onMutate: async (inLibrary) => {
      setFeedback(null);
      await queryClient.cancelQueries({ queryKey: queryKeys.series(slug) });
      const previous = queryClient.getQueryData<SeriesCache>(
        queryKeys.series(slug),
      );
      if (previous)
        queryClient.setQueryData(
          queryKeys.series(slug),
          setLibraryState(previous, inLibrary),
        );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous)
        queryClient.setQueryData(queryKeys.series(slug), context.previous);
      setFeedback("L’action n’a pas pu être enregistrée. Réessayez.");
    },
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: queryKeys.library }),
  });

  const chapterMutation = useMutation({
    mutationFn: ({ chapterId, read }: { chapterId: string; read: boolean }) =>
      setChapterProgress(chapterId, read),
    onMutate: async ({ chapterId, read }) => {
      setFeedback(null);
      await queryClient.cancelQueries({ queryKey: queryKeys.series(slug) });
      const previous = queryClient.getQueryData<SeriesCache>(
        queryKeys.series(slug),
      );
      if (previous)
        queryClient.setQueryData(
          queryKeys.series(slug),
          toggleChapterInCache(previous, chapterId, read),
        );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous)
        queryClient.setQueryData(queryKeys.series(slug), context.previous);
      setFeedback(
        "La progression n’a pas été enregistrée. Votre modification a été annulée.",
      );
    },
    onSuccess: (response) => {
      queryClient.setQueryData<SeriesCache>(queryKeys.series(slug), (cache) =>
        cache ? replaceSeriesProgress(cache, response.data.progress) : cache,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.library });
    },
  });

  const readThroughMutation = useMutation({
    mutationFn: ({
      seriesId,
      chapterId,
    }: {
      seriesId: string;
      chapterId: string;
    }) => readThrough(seriesId, chapterId),
    onMutate: async ({ chapterId }) => {
      setFeedback(null);
      await queryClient.cancelQueries({ queryKey: queryKeys.series(slug) });
      const previous = queryClient.getQueryData<SeriesCache>(
        queryKeys.series(slug),
      );
      if (previous)
        queryClient.setQueryData(
          queryKeys.series(slug),
          readThroughInCache(previous, chapterId),
        );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous)
        queryClient.setQueryData(queryKeys.series(slug), context.previous);
      setFeedback(
        "Le marquage groupé a échoué. Votre progression a été restaurée.",
      );
    },
    onSuccess: (response) => {
      queryClient.setQueryData<SeriesCache>(queryKeys.series(slug), (cache) =>
        cache ? replaceSeriesProgress(cache, response.data.progress) : cache,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.library });
    },
  });

  if (detail.isPending) return <SeriesLoading />;
  if (detail.isError || !detail.data.pages[0]) {
    return (
      <div
        className="mx-auto max-w-2xl rounded-[2rem] bg-rose-50 px-6 py-10 text-center text-rose-800"
        role="alert"
      >
        <h1 className="text-xl font-bold">Série indisponible</h1>
        <p className="mt-2 text-sm">
          Cette fiche ne peut pas être affichée pour le moment.
        </p>
        <Button asChild className="mt-6" variant="outline">
          <Link href="/explore">Retour à Explorer</Link>
        </Button>
      </div>
    );
  }

  const first = detail.data.pages[0].data;
  const chapters = detail.data.pages.flatMap((page) => page.data.chapters);
  return (
    <div className="mx-auto max-w-4xl">
      <Link
        className="inline-flex min-h-11 items-center gap-2 rounded-xl pr-3 text-sm font-semibold text-muted-foreground hover:text-foreground"
        href="/explore"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Retour
      </Link>

      <section className="mt-4 grid gap-6 sm:grid-cols-[180px_minmax(0,1fr)] sm:items-start">
        <CoverImage
          alt={`Couverture de ${first.series.title}`}
          className="aspect-[2/3] w-32 rounded-[1.5rem] shadow-sm sm:w-full"
          priority
          src={first.series.coverUrl}
        />
        <div className="min-w-0">
          <div className="flex flex-wrap gap-2 text-xs font-semibold text-muted-foreground">
            <span className="rounded-full bg-secondary px-3 py-1.5">
              {typeLabel(first.series.type)}
            </span>
            <span className="rounded-full bg-secondary px-3 py-1.5">
              {statusLabel(first.series.status)}
            </span>
            {first.series.publicationYear ? (
              <span className="rounded-full bg-secondary px-3 py-1.5">
                {first.series.publicationYear}
              </span>
            ) : null}
          </div>
          <h1 className="mt-4 break-words text-3xl font-bold leading-tight tracking-[-0.04em] sm:text-4xl">
            {first.series.title}
          </h1>
          {first.series.alternativeTitles.length ? (
            <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
              {first.series.alternativeTitles.slice(0, 3).join(" · ")}
            </p>
          ) : null}
          <div className="mt-6 flex flex-wrap gap-3">
            <Button
              className="h-12 rounded-2xl"
              disabled={libraryMutation.isPending}
              onClick={() =>
                requireAuth() && libraryMutation.mutate(!first.inLibrary)
              }
              variant={first.inLibrary ? "outline" : "default"}
            >
              {first.inLibrary ? (
                <X aria-hidden="true" className="size-4" />
              ) : (
                <Library aria-hidden="true" className="size-4" />
              )}
              {first.inLibrary
                ? "Retirer de ma bibliothèque"
                : "Ajouter à ma bibliothèque"}
            </Button>
          </div>
          {first.inLibrary ? (
            <p className="mt-2 text-xs text-muted-foreground">
              La retirer conservera toute votre progression.
            </p>
          ) : null}
          {first.series.description ? (
            <p className="mt-6 whitespace-pre-line text-sm leading-7 text-muted-foreground sm:text-base">
              {first.series.description}
            </p>
          ) : (
            <p className="mt-6 text-sm italic text-muted-foreground">
              Aucune description disponible.
            </p>
          )}
        </div>
      </section>

      <section
        className="mt-9 rounded-[1.75rem] border bg-card p-5 sm:p-6"
        aria-labelledby="progress-title"
      >
        <div className="flex items-end justify-between gap-4">
          <div>
            <p
              className="text-sm font-semibold text-muted-foreground"
              id="progress-title"
            >
              Progression
            </p>
            <p className="mt-1 text-2xl font-bold">
              {first.progress.read}{" "}
              <span className="text-base font-medium text-muted-foreground">
                / {first.progress.total}
              </span>
            </p>
          </div>
          <p className="text-sm font-bold text-primary">
            {first.progress.percentage}%
          </p>
        </div>
        <div className="mt-4">
          <ProgressBar value={first.progress.percentage} />
        </div>
        {first.progress.nextChapter ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Prochaine lecture :{" "}
            <span className="font-semibold text-foreground">
              chapitre {first.progress.nextChapter.numberLabel}
            </span>
          </p>
        ) : first.progress.total > 0 ? (
          <p className="mt-4 text-sm font-semibold text-emerald-700">
            Tous les chapitres sont lus.
          </p>
        ) : null}
      </section>

      {feedback ? (
        <p
          className="mt-5 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700"
          role="alert"
        >
          {feedback}
        </p>
      ) : null}

      <section className="mt-9" aria-labelledby="chapters-title">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-primary">Lecture</p>
            <h2 className="mt-1 text-2xl font-bold" id="chapters-title">
              Chapitres
            </h2>
          </div>
          <span className="text-sm font-medium text-muted-foreground">
            {first.progress.total} disponible
            {first.progress.total > 1 ? "s" : ""}
          </span>
        </div>
        {chapters.length === 0 ? (
          <div className="mt-5 rounded-[1.75rem] border border-dashed bg-card px-6 py-10 text-center">
            <p className="font-semibold">Aucun chapitre synchronisé</p>
            <p className="mt-2 text-sm text-muted-foreground">
              La fiche reste disponible pendant la prochaine synchronisation du
              catalogue.
            </p>
          </div>
        ) : (
          <ul className="mt-5 overflow-hidden rounded-[1.75rem] border bg-card">
            {chapters.map((chapter) => {
              const pendingToggle =
                chapterMutation.isPending &&
                chapterMutation.variables.chapterId === chapter.id;
              const pendingBulk =
                readThroughMutation.isPending &&
                readThroughMutation.variables.chapterId === chapter.id;
              return (
                <li
                  className="flex min-h-16 items-center gap-2 border-b px-2 last:border-b-0 sm:px-3"
                  id={`chapter-${chapter.id}`}
                  key={chapter.id}
                >
                  <button
                    aria-label={
                      chapter.read
                        ? `Marquer le chapitre ${chapter.numberLabel} comme non lu`
                        : `Marquer le chapitre ${chapter.numberLabel} comme lu`
                    }
                    aria-pressed={chapter.read}
                    className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 text-left transition hover:bg-secondary/60 disabled:opacity-60 sm:px-3"
                    disabled={pendingToggle}
                    onClick={() =>
                      requireAuth() &&
                      chapterMutation.mutate({
                        chapterId: chapter.id,
                        read: !chapter.read,
                      })
                    }
                    type="button"
                  >
                    <span
                      className={cn(
                        "grid size-9 shrink-0 place-items-center rounded-full border-2 transition",
                        chapter.read
                          ? "border-primary bg-primary text-white"
                          : "border-stone-300 text-muted-foreground",
                      )}
                    >
                      {chapter.read ? (
                        <Check aria-hidden="true" className="size-5" />
                      ) : (
                        <Circle aria-hidden="true" className="size-4" />
                      )}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={cn(
                          "block font-semibold",
                          chapter.read && "text-muted-foreground",
                        )}
                      >
                        Chapitre {chapter.numberLabel}
                      </span>
                      {chapter.title ? (
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                          {chapter.title}
                        </span>
                      ) : null}
                    </span>
                  </button>
                  {!chapter.read ? (
                    <button
                      className="min-h-11 shrink-0 rounded-xl px-2 text-xs font-semibold text-muted-foreground transition hover:bg-secondary hover:text-foreground sm:px-3"
                      disabled={pendingBulk}
                      onClick={() =>
                        requireAuth() &&
                        readThroughMutation.mutate({
                          seriesId: first.series.id,
                          chapterId: chapter.id,
                        })
                      }
                      title={`Marquer les chapitres jusqu’au ${chapter.numberLabel} comme lus`}
                      type="button"
                    >
                      <BookCheck
                        aria-hidden="true"
                        className="mx-auto size-4 sm:mr-1 sm:inline"
                      />
                      <span className="sr-only sm:not-sr-only">
                        Lire jusqu’ici
                      </span>
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {detail.hasNextPage ? (
          <Button
            className="mt-5 h-12 w-full rounded-2xl"
            disabled={detail.isFetchingNextPage}
            onClick={() => void detail.fetchNextPage()}
            variant="outline"
          >
            <ChevronDown aria-hidden="true" className="size-4" />
            {detail.isFetchingNextPage ? "Chargement…" : "Charger la suite"}
          </Button>
        ) : null}
      </section>
    </div>
  );
}

function SeriesLoading() {
  return (
    <div className="mx-auto max-w-4xl">
      <Skeleton className="h-11 w-24" />
      <div className="mt-4 flex gap-5">
        <Skeleton className="h-48 w-32 shrink-0 rounded-[1.5rem]" />
        <div className="flex-1">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="mt-4 h-10 w-4/5" />
          <Skeleton className="mt-5 h-12 w-48" />
        </div>
      </div>
      <Skeleton className="mt-9 h-32 rounded-[1.75rem]" />
      <Skeleton className="mt-8 h-96 rounded-[1.75rem]" />
    </div>
  );
}
