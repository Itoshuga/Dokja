"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Compass,
  LoaderCircle,
  Search,
  SearchX,
  X,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { CoverImage } from "@/components/cover-image";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { importSeries, queryKeys, searchSeries } from "@/lib/api";
import { typeLabel } from "@/lib/labels";

export function ExplorePage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const debounced = useDebouncedValue(query.trim());

  useEffect(() => {
    const desired = debounced.length >= 2 ? debounced : "";
    if ((searchParams.get("q") ?? "") === desired) return;
    const params = new URLSearchParams(searchParams.toString());
    if (desired) params.set("q", desired);
    else params.delete("q");
    const next = params.toString();
    router.replace(next ? `/explore?${next}` : "/explore", { scroll: false });
  }, [debounced, router, searchParams]);

  const search = useQuery({
    queryKey: queryKeys.explore(debounced),
    queryFn: () => searchSeries(debounced),
    enabled: debounced.length >= 2,
    staleTime: 5 * 60_000,
  });
  const openSeries = useMutation({
    mutationFn: importSeries,
    onSuccess: (response) =>
      router.push(`/series/${response.data.series.slug}`),
  });

  return (
    <div className="mx-auto max-w-3xl">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
          Catalogue
        </p>
        <h1 className="mt-2 text-[2rem] font-bold tracking-[-0.04em] sm:text-4xl">
          Explorer
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
          Quel manga, manhwa ou manhua lisez-vous en ce moment ?
        </p>
      </header>

      <div className="relative mt-6">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
        />
        <label className="sr-only" htmlFor="series-search">
          Rechercher un manga, manhwa ou manhua
        </label>
        <input
          autoCapitalize="none"
          autoComplete="off"
          className="h-14 w-full rounded-2xl border bg-card pl-12 pr-12 text-base outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-4 focus:ring-primary/10"
          enterKeyHint="search"
          id="series-search"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setQuery("");
          }}
          placeholder="Rechercher un titre…"
          spellCheck={false}
          type="search"
          value={query}
        />
        {query ? (
          <button
            aria-label="Effacer la recherche"
            className="absolute right-2 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-xl text-muted-foreground transition hover:bg-secondary hover:text-foreground"
            onClick={() => setQuery("")}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        ) : null}
      </div>

      <section aria-live="polite" className="mt-6">
        {query.trim().length < 2 ? (
          <div className="py-12 text-center sm:py-16">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-secondary text-primary">
              <Compass aria-hidden="true" className="size-5" />
            </span>
            <p className="mt-4 font-semibold">
              Trouvez votre prochaine lecture
            </p>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Saisissez au moins deux caractères pour commencer.
            </p>
          </div>
        ) : search.isPending ? (
          <SearchLoading />
        ) : search.isError ? (
          <div
            className="rounded-2xl bg-rose-50 px-5 py-7 text-center text-rose-800"
            role="alert"
          >
            <p className="font-semibold">
              La recherche externe est momentanément indisponible.
            </p>
            <p className="mt-1.5 text-sm">
              Votre bibliothèque reste accessible pendant ce temps.
            </p>
            <Button
              className="mt-4"
              onClick={() => void search.refetch()}
              variant="outline"
            >
              Réessayer
            </Button>
          </div>
        ) : search.data.data.length === 0 ? (
          <div className="py-12 text-center">
            <SearchX
              aria-hidden="true"
              className="mx-auto size-6 text-muted-foreground"
            />
            <p className="mt-4 font-semibold">
              Aucun résultat pour « {debounced} »
            </p>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Essayez un titre alternatif ou son nom original.
            </p>
          </div>
        ) : (
          <>
            <p className="mb-2 text-xs font-semibold text-muted-foreground">
              {search.data.data.length} résultat
              {search.data.data.length > 1 ? "s" : ""}
            </p>
            <ul className="divide-y border-y">
              {search.data.data.map((result) => {
                const pending =
                  openSeries.isPending &&
                  openSeries.variables.externalId === result.externalId;
                return (
                  <li key={`${result.provider}:${result.externalId}`}>
                    <button
                      aria-busy={pending}
                      className="group flex min-h-[7.5rem] w-full items-center gap-3 py-3 text-left transition disabled:cursor-wait disabled:opacity-60 sm:gap-4"
                      disabled={openSeries.isPending}
                      onClick={() =>
                        openSeries.mutate({
                          provider: result.provider,
                          externalId: result.externalId,
                        })
                      }
                      type="button"
                    >
                      <CoverImage
                        alt={`Couverture de ${result.title}`}
                        className="h-24 w-16 shrink-0 rounded-lg"
                        sizes="64px"
                        src={result.coverUrl}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-sm font-bold leading-5 group-hover:text-primary sm:text-base sm:leading-6">
                          {result.title}
                        </span>
                        <span className="mt-1.5 block text-sm text-muted-foreground">
                          {[typeLabel(result.type), result.publicationYear]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        {pending ? (
                          <span className="mt-2 block text-xs font-semibold text-primary">
                            Ouverture de la série…
                          </span>
                        ) : result.matchedTitle &&
                          result.matchedTitle !== result.title ? (
                          <span className="mt-2 line-clamp-1 block text-xs text-muted-foreground">
                            Aussi trouvé sous « {result.matchedTitle} »
                          </span>
                        ) : null}
                      </span>
                      {pending ? (
                        <LoaderCircle
                          aria-label="Ouverture en cours"
                          className="mr-1 size-5 shrink-0 animate-spin text-primary"
                        />
                      ) : (
                        <ArrowRight
                          aria-hidden="true"
                          className="mr-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {openSeries.isError ? (
          <p
            className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700"
            role="alert"
          >
            Impossible d’ouvrir cette série pour le moment. Vous pouvez
            réessayer.
          </p>
        ) : null}
      </section>
    </div>
  );
}

function SearchLoading() {
  return (
    <div className="divide-y border-y" aria-label="Recherche en cours">
      {[0, 1, 2, 3].map((item) => (
        <div className="flex gap-3 py-3 sm:gap-4" key={item}>
          <Skeleton className="h-24 w-16 shrink-0 rounded-lg" />
          <div className="flex-1 py-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="mt-3 h-3 w-1/3" />
            <Skeleton className="mt-5 h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}
