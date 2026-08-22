"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { UseMutationResult, UseQueryResult } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  CircleAlert,
  LoaderCircle,
  Search,
  SearchX,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { CoverImage } from "@/components/cover-image";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  activityKeys,
  addToLibrary,
  ApiError,
  completeOnboarding,
  getLibrary,
  getOnboardingStatus,
  homeKeys,
  importSeries,
  onboardingKeys,
  queryKeys,
  removeFromLibrary,
  searchChapters,
  searchSeries,
  setInitialProgress,
  type ChapterPickerItem,
  type InitialProgressInput,
  type LibraryItem,
  type SearchResult,
} from "@/lib/api";
import { typeLabel } from "@/lib/labels";
import { cn } from "@/lib/utils";

type Step = 1 | 2 | 3;
type ProgressMode = InitialProgressInput["mode"];
type SaveState = "idle" | "dirty" | "pending" | "saved" | "error";

const STEP_STORAGE_KEY = "dokja:onboarding-step";
const EMPTY_LIBRARY_ITEMS: readonly LibraryItem[] = [];
const onboardingLibraryParams = {
  status: "ALL",
  query: "",
  sort: "RECENTLY_ADDED",
} as const;

export function OnboardingPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>(1);
  const [query, setQuery] = useState("");
  const [saveStates, setSaveStates] = useState<Record<string, SaveState>>({});
  const debouncedQuery = useDebouncedValue(query.trim());

  const status = useQuery({
    queryKey: onboardingKeys.status,
    queryFn: getOnboardingStatus,
    staleTime: 30_000,
  });
  const library = useQuery({
    queryKey: queryKeys.libraryList(onboardingLibraryParams),
    queryFn: () => getLibrary(onboardingLibraryParams, 1, 50),
    staleTime: 15_000,
  });
  const search = useQuery({
    queryKey: queryKeys.explore(debouncedQuery),
    queryFn: () => searchSeries(debouncedQuery),
    enabled: step === 2 && debouncedQuery.length >= 2,
    staleTime: 5 * 60_000,
  });

  const selected = library.data?.data.items ?? EMPTY_LIBRARY_ITEMS;
  const selectedTitles = useMemo(
    () =>
      new Set(
        selected.map((item) => item.series.title.trim().toLocaleLowerCase()),
      ),
    [selected],
  );

  const goToStep = useCallback((next: Step) => {
    setStep(next);
    window.localStorage.setItem(STEP_STORAGE_KEY, String(next));
  }, []);

  useEffect(() => {
    const stored = Number(window.localStorage.getItem(STEP_STORAGE_KEY));
    if (stored !== 2 && stored !== 3) return;
    const timer = window.setTimeout(() => setStep(stored), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (status.data?.data.completed) router.replace("/home");
  }, [router, status.data?.data.completed]);

  useEffect(() => {
    headingRef.current?.focus();
    if (step === 2) searchInputRef.current?.focus({ preventScroll: true });
  }, [step]);

  useEffect(() => {
    if (library.isPending || selected.length > 0 || step !== 3) return;
    const timer = window.setTimeout(() => goToStep(2), 0);
    return () => window.clearTimeout(timer);
  }, [goToStep, library.isPending, selected.length, step]);

  const refreshLibrary = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.library });

  const addSeries = useMutation({
    mutationFn: async (result: SearchResult) => {
      const imported = await importSeries({
        provider: result.provider,
        externalId: result.externalId,
      });
      await addToLibrary(imported.data.series.id, "PLANNED");
      return imported.data.series.id;
    },
    onSuccess: () => void refreshLibrary(),
  });
  const removeSeries = useMutation({
    mutationFn: removeFromLibrary,
    onSuccess: () => void refreshLibrary(),
  });

  const finish = useMutation({
    mutationFn: completeOnboarding,
    onSuccess: async () => {
      window.localStorage.removeItem(STEP_STORAGE_KEY);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: onboardingKeys.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.library }),
        queryClient.invalidateQueries({ queryKey: homeKeys.all }),
        queryClient.invalidateQueries({ queryKey: activityKeys.all }),
      ]);
      router.replace("/home");
      router.refresh();
    },
  });

  const blocked = Object.values(saveStates).some((state) =>
    ["dirty", "pending", "error"].includes(state),
  );

  return (
    <main className="min-h-dvh bg-[#fbfaf8] text-[#191816]">
      <OnboardingHeader
        completing={finish.isPending}
        onSkip={() => finish.mutate()}
        step={step}
      />

      <div className="mx-auto w-full max-w-3xl px-4 pb-36 pt-8 sm:px-7 sm:pt-12">
        {step === 1 ? (
          <WelcomeStep headingRef={headingRef} onContinue={() => goToStep(2)} />
        ) : null}

        {step === 2 ? (
          <SeriesSelectionStep
            addMutation={addSeries}
            debouncedQuery={debouncedQuery}
            headingRef={headingRef}
            libraryPending={library.isPending}
            onClear={() => setQuery("")}
            onQueryChange={setQuery}
            query={query}
            removeMutation={removeSeries}
            search={search}
            searchInputRef={searchInputRef}
            selected={selected}
            selectedTitles={selectedTitles}
          />
        ) : null}

        {step === 3 ? (
          <ProgressStep
            headingRef={headingRef}
            onSaveState={(seriesId, state) =>
              setSaveStates((current) => ({
                ...current,
                [seriesId]: state,
              }))
            }
            selected={selected}
          />
        ) : null}
      </div>

      {step > 1 ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-black/5 bg-[#fbfaf8]/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:px-7">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <Button
              className="h-12 px-4"
              onClick={() => goToStep(step === 3 ? 2 : 1)}
              variant="ghost"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Retour
            </Button>
            {step === 2 ? (
              <Button
                className="h-12 min-w-40 px-6"
                disabled={selected.length === 0 || library.isPending}
                onClick={() => goToStep(3)}
              >
                Continuer ({selected.length})
                <ArrowRight aria-hidden="true" className="size-4" />
              </Button>
            ) : (
              <Button
                className="h-12 min-w-40 px-6"
                disabled={blocked || finish.isPending}
                onClick={() => finish.mutate()}
              >
                {finish.isPending ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="size-4 animate-spin"
                  />
                ) : (
                  <Check aria-hidden="true" className="size-4" />
                )}
                Terminer
              </Button>
            )}
          </div>
          {finish.isError ? (
            <p
              className="mx-auto mt-2 max-w-3xl text-right text-sm text-rose-700"
              role="alert"
            >
              Impossible de terminer pour le moment. Réessayez.
            </p>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}

function OnboardingHeader({
  step,
  completing,
  onSkip,
}: {
  step: Step;
  completing: boolean;
  onSkip: () => void;
}) {
  return (
    <header className="px-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-7 sm:pt-6">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
        <span className="inline-flex min-h-11 items-center gap-2.5 text-sm font-bold">
          <span className="grid size-8 place-items-center rounded-xl bg-foreground text-background">
            <BookOpen aria-hidden="true" className="size-4" />
          </span>
          Dokja
        </span>
        <Button
          className="h-11 px-3 text-muted-foreground"
          disabled={completing}
          onClick={onSkip}
          variant="ghost"
        >
          Passer pour l’instant
        </Button>
      </div>
      <div
        aria-label={`Étape ${step} sur 3`}
        className="mx-auto mt-5 flex max-w-3xl gap-2"
        role="progressbar"
        aria-valuemax={3}
        aria-valuemin={1}
        aria-valuenow={step}
      >
        {[1, 2, 3].map((item) => (
          <span
            aria-hidden="true"
            className={cn(
              "h-1 flex-1 rounded-full transition-colors",
              item <= step ? "bg-primary" : "bg-black/10",
            )}
            key={item}
          />
        ))}
      </div>
    </header>
  );
}

function WelcomeStep({
  headingRef,
  onContinue,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onContinue: () => void;
}) {
  return (
    <section className="onboarding-step mx-auto flex min-h-[65dvh] max-w-xl flex-col justify-center text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
        <BookOpen aria-hidden="true" className="size-6" />
      </span>
      <h1
        className="mt-6 text-4xl font-bold leading-[1.02] tracking-[-0.05em] outline-none sm:text-5xl"
        ref={headingRef}
        tabIndex={-1}
      >
        Votre prochaine lecture commence ici.
      </h1>
      <p className="mx-auto mt-5 max-w-md text-base leading-7 text-muted-foreground sm:text-lg">
        Trouvez les séries que vous lisez et indiquez simplement où vous en
        êtes. Dokja s’occupe du reste.
      </p>
      <Button className="mx-auto mt-8 h-12 px-7" onClick={onContinue}>
        Commencer
        <ArrowRight aria-hidden="true" className="size-4" />
      </Button>
    </section>
  );
}

type SeriesSelectionStepProps = Readonly<{
  addMutation: UseMutationResult<string, Error, SearchResult>;
  debouncedQuery: string;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  libraryPending: boolean;
  onClear: () => void;
  onQueryChange: (value: string) => void;
  query: string;
  removeMutation: UseMutationResult<
    Awaited<ReturnType<typeof removeFromLibrary>>,
    Error,
    string
  >;
  search: UseQueryResult<Awaited<ReturnType<typeof searchSeries>>, Error>;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  selected: readonly LibraryItem[];
  selectedTitles: ReadonlySet<string>;
}>;

function SeriesSelectionStep({
  addMutation,
  debouncedQuery,
  headingRef,
  libraryPending,
  onClear,
  onQueryChange,
  query,
  removeMutation,
  search,
  searchInputRef,
  selected,
  selectedTitles,
}: SeriesSelectionStepProps) {
  return (
    <section className="onboarding-step">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
        Vos premières séries
      </p>
      <h1
        className="mt-2 text-3xl font-bold tracking-[-0.04em] outline-none sm:text-4xl"
        ref={headingRef}
        tabIndex={-1}
      >
        Que lisez-vous en ce moment ?
      </h1>
      <p className="mt-3 max-w-xl leading-7 text-muted-foreground">
        Ajoutez une ou plusieurs séries. Elles sont enregistrées immédiatement
        dans votre bibliothèque.
      </p>

      {libraryPending ? (
        <Skeleton className="mt-6 h-20 rounded-2xl" />
      ) : selected.length > 0 ? (
        <div className="mt-6" aria-label="Séries sélectionnées">
          <p className="text-xs font-semibold text-muted-foreground">
            {selected.length} sélectionnée{selected.length > 1 ? "s" : ""}
          </p>
          <ul className="mt-2 flex gap-2 overflow-x-auto pb-2">
            {selected.map((item) => {
              const removing =
                removeMutation.isPending &&
                removeMutation.variables === item.series.id;
              return (
                <li className="shrink-0" key={item.series.id}>
                  <button
                    aria-label={`Retirer ${item.series.title}`}
                    className="flex min-h-12 max-w-52 items-center gap-2 rounded-xl bg-primary/10 py-1.5 pl-1.5 pr-3 text-left text-sm font-semibold text-primary"
                    disabled={removeMutation.isPending}
                    onClick={() => removeMutation.mutate(item.series.id)}
                    type="button"
                  >
                    <CoverImage
                      alt=""
                      className="h-9 w-6 shrink-0 rounded-md"
                      sizes="24px"
                      src={item.series.coverUrl}
                    />
                    <span className="line-clamp-1 min-w-0">
                      {item.series.title}
                    </span>
                    {removing ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : (
                      <X className="size-4" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div className="relative mt-6">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
        />
        <label className="sr-only" htmlFor="onboarding-series-search">
          Rechercher un manga, manhwa ou manhua
        </label>
        <input
          autoCapitalize="none"
          autoComplete="off"
          className="h-14 w-full rounded-2xl border bg-white pl-12 pr-12 text-base outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-4 focus:ring-primary/10"
          enterKeyHint="search"
          id="onboarding-series-search"
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") onClear();
          }}
          placeholder="Rechercher un titre…"
          ref={searchInputRef}
          spellCheck={false}
          type="search"
          value={query}
        />
        {query ? (
          <button
            aria-label="Effacer la recherche"
            className="absolute right-2 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-xl text-muted-foreground hover:bg-secondary"
            onClick={onClear}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        ) : null}
      </div>

      <div aria-live="polite" className="mt-5">
        {query.trim().length < 2 ? (
          <div className="py-12 text-center">
            <p className="font-semibold">Recherchez votre lecture actuelle</p>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Deux caractères suffisent pour commencer.
            </p>
          </div>
        ) : search.isPending ? (
          <SeriesSearchLoading />
        ) : search.isError ? (
          <InlineError
            message="La recherche est momentanément indisponible."
            onRetry={() => void search.refetch()}
          />
        ) : search.data?.data.length === 0 ? (
          <div className="py-12 text-center">
            <SearchX className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-3 font-semibold">
              Aucun résultat pour « {debouncedQuery} »
            </p>
          </div>
        ) : (
          <ul className="divide-y border-y border-black/10">
            {search.data?.data.map((result) => {
              const alreadySelected = selectedTitles.has(
                result.title.trim().toLocaleLowerCase(),
              );
              const pending =
                addMutation.isPending &&
                addMutation.variables.externalId === result.externalId;
              return (
                <li
                  className="flex min-h-28 items-center gap-3 py-3 sm:gap-4"
                  key={`${result.provider}:${result.externalId}`}
                >
                  <CoverImage
                    alt={`Couverture de ${result.title}`}
                    className="h-24 w-16 shrink-0 rounded-lg"
                    sizes="64px"
                    src={result.coverUrl}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-bold leading-5 sm:text-base">
                      {result.title}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {[typeLabel(result.type), result.publicationYear]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <Button
                    aria-label={`Ajouter ${result.title}`}
                    className="h-11 min-w-24 px-3"
                    disabled={addMutation.isPending || alreadySelected}
                    onClick={() => addMutation.mutate(result)}
                    variant={pending || alreadySelected ? "outline" : "default"}
                  >
                    {pending ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : (
                      <Check className="size-4" />
                    )}
                    {pending
                      ? "Ajout…"
                      : alreadySelected
                        ? "Ajoutée"
                        : "Ajouter"}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {addMutation.isError || removeMutation.isError ? (
          <p
            className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700"
            role="alert"
          >
            Cette modification n’a pas pu être enregistrée. Réessayez.
          </p>
        ) : null}
      </div>
    </section>
  );
}

function ProgressStep({
  headingRef,
  onSaveState,
  selected,
}: {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onSaveState: (seriesId: string, state: SaveState) => void;
  selected: readonly LibraryItem[];
}) {
  return (
    <section className="onboarding-step">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
        Progression initiale
      </p>
      <h1
        className="mt-2 text-3xl font-bold tracking-[-0.04em] outline-none sm:text-4xl"
        ref={headingRef}
        tabIndex={-1}
      >
        Où en êtes-vous ?
      </h1>
      <p className="mt-3 max-w-2xl leading-7 text-muted-foreground">
        Configurez chaque série rapidement. Cette initialisation ne sera pas
        comptée comme une séance de lecture aujourd’hui.
      </p>
      <div className="mt-7 space-y-5">
        {selected.map((item) => (
          <ProgressSetupCard
            item={item}
            key={item.series.id}
            onSaveState={onSaveState}
          />
        ))}
      </div>
    </section>
  );
}

function ProgressSetupCard({
  item,
  onSaveState,
}: {
  item: LibraryItem;
  onSaveState: (seriesId: string, state: SaveState) => void;
}) {
  const queryClient = useQueryClient();
  const initialMode: ProgressMode =
    item.status === "PLANNED"
      ? "PLANNED"
      : item.status === "COMPLETED" || item.isUpToDate
        ? "FINISHED"
        : "READING";
  const [mode, setMode] = useState<ProgressMode>(initialMode);
  const [chapterQuery, setChapterQuery] = useState("");
  const [selectedChapter, setSelectedChapter] =
    useState<ChapterPickerItem | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const debouncedChapter = useDebouncedValue(chapterQuery.trim(), 220);

  const chapters = useQuery({
    queryKey: onboardingKeys.chapters(item.series.id, debouncedChapter),
    queryFn: () => searchChapters(item.series.id, debouncedChapter),
    enabled: mode === "READING" && debouncedChapter.length > 0,
    staleTime: 2 * 60_000,
  });
  const save = useMutation({
    mutationFn: (input: InitialProgressInput) =>
      setInitialProgress(item.series.id, input),
    onMutate: () => {
      setSaveState("pending");
      onSaveState(item.series.id, "pending");
    },
    onSuccess: async () => {
      setSaveState("saved");
      onSaveState(item.series.id, "saved");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.library }),
        queryClient.invalidateQueries({ queryKey: homeKeys.all }),
        queryClient.invalidateQueries({ queryKey: activityKeys.all }),
      ]);
    },
    onError: () => {
      setSaveState("error");
      onSaveState(item.series.id, "error");
    },
  });

  const chooseMode = (next: ProgressMode) => {
    setMode(next);
    setSelectedChapter(null);
    setChapterQuery("");
    setSaveState("dirty");
    onSaveState(item.series.id, "dirty");
  };

  const saveChoice = () => {
    if (mode === "READING") {
      if (!selectedChapter) return;
      save.mutate({ mode, chapterId: selectedChapter.id });
    } else {
      save.mutate({ mode });
    }
  };

  const notReady =
    save.error instanceof ApiError && save.error.code === "CHAPTERS_NOT_READY";

  return (
    <article className="rounded-[1.5rem] bg-white p-4 shadow-[0_1px_0_rgba(0,0,0,0.05),0_10px_35px_rgba(45,40,35,0.05)] sm:p-5">
      <div className="flex gap-3">
        <CoverImage
          alt={`Couverture de ${item.series.title}`}
          className="h-[6.75rem] w-[4.5rem] shrink-0 rounded-xl"
          sizes="72px"
          src={item.series.coverUrl}
        />
        <div className="min-w-0 flex-1 pt-1">
          <h2 className="line-clamp-2 font-bold leading-5">
            {item.series.title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {typeLabel(item.series.type)} · {item.progress.total} chapitre
            {item.progress.total > 1 ? "s" : ""}
          </p>
          {item.progress.read > 0 ? (
            <p className="mt-2 text-xs font-semibold text-primary">
              {item.progress.read} déjà marqué
              {item.progress.read > 1 ? "s" : ""} comme lu
              {item.progress.read > 1 ? "s" : ""}
            </p>
          ) : null}
        </div>
      </div>

      <fieldset className="mt-4">
        <legend className="sr-only">
          Progression pour {item.series.title}
        </legend>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["PLANNED", "Pas commencé"],
              ["READING", "En lecture"],
              ["FINISHED", "Tout lu"],
            ] as const
          ).map(([value, label]) => (
            <button
              aria-pressed={mode === value}
              className={cn(
                "min-h-12 rounded-xl px-2 text-xs font-semibold transition sm:text-sm",
                mode === value
                  ? "bg-foreground text-background"
                  : "bg-secondary text-foreground hover:bg-black/10",
              )}
              key={value}
              onClick={() => chooseMode(value)}
              type="button"
            >
              {mode === value ? (
                <Check aria-hidden="true" className="mr-1 inline size-3.5" />
              ) : null}
              {label}
            </button>
          ))}
        </div>
      </fieldset>

      {mode === "READING" ? (
        <div className="mt-4">
          <label
            className="text-sm font-semibold"
            htmlFor={`chapter-${item.series.id}`}
          >
            Dernier chapitre lu
          </label>
          <div className="relative mt-2">
            <Search
              aria-hidden="true"
              className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              autoComplete="off"
              className="h-12 w-full rounded-xl border bg-background pl-10 pr-3 outline-none focus:border-primary focus:ring-4 focus:ring-primary/10"
              id={`chapter-${item.series.id}`}
              enterKeyHint="search"
              onChange={(event) => {
                setChapterQuery(event.target.value);
                setSelectedChapter(null);
                setSaveState("dirty");
                onSaveState(item.series.id, "dirty");
              }}
              placeholder="Ex. 100, 100.5, Special…"
              value={chapterQuery}
            />
          </div>
          {chapters.isPending && debouncedChapter ? (
            <div
              className="mt-2 space-y-1"
              aria-label="Recherche des chapitres"
            >
              <Skeleton className="h-11 rounded-xl" />
              <Skeleton className="h-11 rounded-xl" />
            </div>
          ) : chapters.isError ? (
            <InlineError
              message="Impossible de préparer les chapitres."
              onRetry={() => void chapters.refetch()}
            />
          ) : chapters.data?.data.length === 0 && debouncedChapter ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Aucun chapitre correspondant. La synchronisation est peut-être
              encore en cours.
            </p>
          ) : chapters.data?.data.length ? (
            <ul className="mt-2 max-h-52 overflow-y-auto rounded-xl bg-secondary p-1">
              {chapters.data.data.map((chapter) => (
                <li key={chapter.id}>
                  <button
                    aria-pressed={selectedChapter?.id === chapter.id}
                    className={cn(
                      "flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm",
                      selectedChapter?.id === chapter.id
                        ? "bg-white font-semibold text-primary shadow-sm"
                        : "hover:bg-white/70",
                    )}
                    onClick={() => {
                      setSelectedChapter(chapter);
                      setChapterQuery(chapter.numberLabel);
                      setSaveState("dirty");
                      onSaveState(item.series.id, "dirty");
                    }}
                    type="button"
                  >
                    <span>Chapitre {chapter.numberLabel}</span>
                    <span className="line-clamp-1 text-xs text-muted-foreground">
                      {chapter.title}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        <p className="mt-4 text-sm leading-6 text-muted-foreground">
          {mode === "PLANNED"
            ? "La série restera dans À lire, sans progression créée."
            : item.series.status === "COMPLETED"
              ? "Tous les chapitres disponibles seront marqués lus et la série terminée."
              : "Tous les chapitres disponibles seront marqués lus. La série restera En lecture et À jour."}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm">
          {saveState === "saved" ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
              <CheckCircle2 className="size-4" /> Enregistré
            </span>
          ) : saveState === "error" ? (
            <span
              className="inline-flex items-center gap-1.5 text-rose-700"
              role="alert"
            >
              <CircleAlert className="size-4" />
              {notReady
                ? "Chapitres en préparation"
                : "Échec de l’enregistrement"}
            </span>
          ) : null}
        </span>
        <Button
          className="h-11"
          disabled={save.isPending || (mode === "READING" && !selectedChapter)}
          onClick={saveChoice}
          variant={saveState === "saved" ? "outline" : "default"}
        >
          {save.isPending ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Check className="size-4" />
          )}
          {saveState === "error" ? "Réessayer" : "Enregistrer"}
        </Button>
      </div>
    </article>
  );
}

function SeriesSearchLoading() {
  return (
    <div className="divide-y border-y" aria-label="Recherche en cours">
      {[0, 1, 2].map((item) => (
        <div className="flex gap-3 py-3" key={item}>
          <Skeleton className="h-24 w-16 shrink-0 rounded-lg" />
          <div className="flex-1 py-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="mt-3 h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

function InlineError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      className="mt-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800"
      role="alert"
    >
      <p>{message}</p>
      <button
        className="mt-2 font-semibold underline"
        onClick={onRetry}
        type="button"
      >
        Réessayer
      </button>
    </div>
  );
}
