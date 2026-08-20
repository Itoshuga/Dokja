"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Compass, Library } from "lucide-react";
import Link from "next/link";

import { CoverImage } from "@/components/cover-image";
import { ProgressBar } from "@/components/progress-bar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getLibrary, queryKeys } from "@/lib/api";
import { typeLabel } from "@/lib/labels";

export function LibraryPage() {
  const library = useQuery({
    queryKey: queryKeys.library,
    queryFn: getLibrary,
  });

  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-primary">Vos lectures</p>
          <h1 className="mt-2 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
            Bibliothèque
          </h1>
        </div>
        {library.data?.data.length ? (
          <span className="rounded-full bg-secondary px-3 py-1.5 text-xs font-semibold text-muted-foreground">
            {library.data.data.length} série
            {library.data.data.length > 1 ? "s" : ""}
          </span>
        ) : null}
      </div>

      {library.isPending ? (
        <div
          className="mt-8 grid gap-4 lg:grid-cols-2"
          aria-label="Bibliothèque en cours de chargement"
        >
          {[0, 1, 2, 3].map((item) => (
            <div
              className="flex gap-4 rounded-3xl border bg-card p-4"
              key={item}
            >
              <Skeleton className="h-32 w-24 shrink-0 rounded-2xl" />
              <div className="flex-1 py-2">
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="mt-4 h-4 w-1/2" />
                <Skeleton className="mt-5 h-2 w-full" />
                <Skeleton className="mt-5 h-9 w-2/3" />
              </div>
            </div>
          ))}
        </div>
      ) : library.isError ? (
        <div
          className="mt-8 rounded-[1.75rem] bg-rose-50 px-6 py-8 text-rose-800"
          role="alert"
        >
          <p className="font-semibold">
            Impossible de charger votre bibliothèque
          </p>
          <p className="mt-2 text-sm">
            Vérifiez votre connexion puis réessayez.
          </p>
          <Button
            className="mt-5"
            onClick={() => void library.refetch()}
            variant="outline"
          >
            Réessayer
          </Button>
        </div>
      ) : library.data.data.length === 0 ? (
        <div className="mt-8 rounded-[2rem] border border-dashed bg-card px-6 py-14 text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-secondary">
            <Library aria-hidden="true" className="size-6" />
          </span>
          <h2 className="mt-5 text-xl font-bold">
            Votre bibliothèque est vide
          </h2>
          <p className="mx-auto mt-2 max-w-sm leading-7 text-muted-foreground">
            Trouvez votre première série et Dokja gardera votre progression.
          </p>
          <Button asChild className="mt-6 h-12 rounded-2xl">
            <Link href="/explore">
              <Compass aria-hidden="true" className="size-4" />
              Explorer
            </Link>
          </Button>
        </div>
      ) : (
        <ul className="mt-8 grid gap-4 lg:grid-cols-2">
          {library.data.data.map((item) => (
            <li key={item.entryId}>
              <article className="flex min-h-44 gap-4 rounded-[1.75rem] border bg-card p-4 shadow-[0_1px_2px_rgba(26,23,20,0.04)]">
                <CoverImage
                  alt={`Couverture de ${item.series.title}`}
                  className="h-36 w-24 shrink-0 rounded-2xl"
                  src={item.series.coverUrl}
                />
                <div className="flex min-w-0 flex-1 flex-col py-1">
                  <div>
                    <p className="line-clamp-2 font-bold leading-6">
                      {item.series.title}
                    </p>
                    <p className="mt-1 text-xs font-medium text-muted-foreground">
                      {typeLabel(item.series.type)}
                    </p>
                  </div>
                  <div className="mt-auto pt-4">
                    <div className="mb-2 flex items-center justify-between gap-3 text-xs font-semibold">
                      <span>
                        {item.progress.read} / {item.progress.total}
                      </span>
                      <span className="text-muted-foreground">
                        {item.progress.percentage}%
                      </span>
                    </div>
                    <ProgressBar value={item.progress.percentage} />
                    <Link
                      className="mt-4 flex min-h-10 items-center justify-between rounded-xl bg-secondary px-3 text-sm font-semibold transition hover:bg-stone-200"
                      href={`/series/${item.series.slug}`}
                    >
                      <span className="truncate">
                        {item.progress.nextChapter
                          ? `Continuer · Chapitre ${item.progress.nextChapter.numberLabel}`
                          : item.progress.total > 0
                            ? "Lecture terminée"
                            : "Voir la série"}
                      </span>
                      <ArrowRight
                        aria-hidden="true"
                        className="size-4 shrink-0"
                      />
                    </Link>
                  </div>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
