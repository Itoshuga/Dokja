"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, LoaderCircle, Search, SearchX } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { CoverImage } from "@/components/cover-image";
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
  });
  const openSeries = useMutation({
    mutationFn: importSeries,
    onSuccess: (response) =>
      router.push(`/series/${response.data.series.slug}`),
  });

  return (
    <div className="mx-auto max-w-3xl">
      <p className="text-sm font-semibold text-primary">Catalogue</p>
      <h1 className="mt-2 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
        Explorer
      </h1>
      <p className="mt-3 max-w-xl leading-7 text-muted-foreground">
        Trouvez votre prochaine lecture et commencez à la suivre en un geste.
      </p>

      <div className="relative mt-7">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
        />
        <label className="sr-only" htmlFor="series-search">
          Rechercher un manga, manhwa ou manhua
        </label>
        <input
          autoComplete="off"
          className="h-14 w-full rounded-2xl border bg-card pl-12 pr-4 text-base shadow-sm outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-4 focus:ring-primary/10"
          id="series-search"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Rechercher un manga…"
          type="search"
          value={query}
        />
      </div>

      <section aria-live="polite" className="mt-6">
        {query.trim().length < 2 ? (
          <div className="rounded-[1.75rem] border border-dashed bg-card px-6 py-12 text-center">
            <Search
              aria-hidden="true"
              className="mx-auto size-7 text-muted-foreground"
            />
            <p className="mt-4 font-semibold">Que souhaitez-vous lire ?</p>
            <p className="mt-2 text-sm text-muted-foreground">
              Saisissez au moins deux caractères.
            </p>
          </div>
        ) : search.isPending ? (
          <div className="space-y-3" aria-label="Recherche en cours">
            {[0, 1, 2].map((item) => (
              <div
                className="flex gap-4 rounded-3xl border bg-card p-3"
                key={item}
              >
                <Skeleton className="h-28 w-20 shrink-0 rounded-2xl" />
                <div className="flex-1 py-2">
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="mt-3 h-4 w-1/3" />
                  <Skeleton className="mt-6 h-4 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : search.isError ? (
          <div
            className="rounded-[1.75rem] bg-rose-50 px-6 py-8 text-center text-rose-800"
            role="alert"
          >
            <p className="font-semibold">
              Recherche momentanément indisponible
            </p>
            <p className="mt-2 text-sm">
              Votre bibliothèque reste accessible. Réessayez dans un instant.
            </p>
          </div>
        ) : search.data.data.length === 0 ? (
          <div className="rounded-[1.75rem] border border-dashed bg-card px-6 py-12 text-center">
            <SearchX
              aria-hidden="true"
              className="mx-auto size-7 text-muted-foreground"
            />
            <p className="mt-4 font-semibold">Aucun résultat</p>
            <p className="mt-2 text-sm text-muted-foreground">
              Essayez un autre titre ou son nom original.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {search.data.data.map((result) => {
              const pending =
                openSeries.isPending &&
                openSeries.variables.externalId === result.externalId;
              return (
                <li key={`${result.provider}:${result.externalId}`}>
                  <button
                    className="group flex min-h-32 w-full items-center gap-4 rounded-3xl border bg-card p-3 text-left shadow-[0_1px_2px_rgba(26,23,20,0.04)] transition hover:border-stone-300 hover:shadow-sm disabled:opacity-60"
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
                      className="h-28 w-20 shrink-0 rounded-2xl"
                      src={result.coverUrl}
                    />
                    <span className="min-w-0 flex-1 py-2">
                      <span className="line-clamp-2 text-base font-bold leading-6">
                        {result.title}
                      </span>
                      <span className="mt-2 block text-sm text-muted-foreground">
                        {[typeLabel(result.type), result.publicationYear]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      {result.matchedTitle &&
                      result.matchedTitle !== result.title ? (
                        <span className="mt-3 line-clamp-1 block text-xs text-muted-foreground">
                          Trouvé via « {result.matchedTitle} »
                        </span>
                      ) : null}
                    </span>
                    {pending ? (
                      <LoaderCircle
                        aria-label="Ouverture en cours"
                        className="mr-2 size-5 shrink-0 animate-spin"
                      />
                    ) : (
                      <ArrowRight
                        aria-hidden="true"
                        className="mr-2 size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1"
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {openSeries.isError ? (
          <p
            className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700"
            role="alert"
          >
            Impossible d’ouvrir cette série pour le moment.
          </p>
        ) : null}
      </section>
    </div>
  );
}
