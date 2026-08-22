"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Clock3,
  Compass,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import Link from "next/link";

import { CoverImage } from "@/components/cover-image";
import { NotificationBell } from "@/components/notification-bell";
import { ProgressBar } from "@/components/progress-bar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getHome, homeKeys, type HomeDashboard } from "@/lib/api";

function seriesHref(slug: string, chapterId?: string) {
  return chapterId
    ? `/series/${slug}?chapter=${encodeURIComponent(chapterId)}#chapters`
    : `/series/${slug}`;
}

function relativeTime(value: string) {
  const elapsed = new Date(value).getTime() - Date.now();
  const formatter = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });
  const minutes = Math.round(elapsed / 60_000);
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute");
  const hours = Math.round(elapsed / 3_600_000);
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour");
  const days = Math.round(elapsed / 86_400_000);
  return formatter.format(days, "day");
}

function SectionHeader({
  title,
  href,
  linkLabel = "Voir tout",
}: {
  title: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="flex items-end justify-between gap-4">
      <h2 className="text-xl font-bold tracking-[-0.025em] sm:text-2xl">
        {title}
      </h2>
      {href ? (
        <Link
          className="inline-flex min-h-10 items-center gap-1 text-sm font-bold text-primary"
          href={href}
        >
          {linkLabel}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      ) : null}
    </div>
  );
}

function ContinueSection({
  items,
}: {
  items: HomeDashboard["continueReading"];
}) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="continue-title">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
            Maintenant
          </p>
          <h2
            className="mt-1 text-2xl font-bold tracking-[-0.03em]"
            id="continue-title"
          >
            À reprendre
          </h2>
        </div>
        <Link
          className="inline-flex min-h-10 items-center gap-1 text-sm font-bold text-primary"
          href="/library?status=reading"
        >
          Bibliothèque
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
      <ul className="mt-4 grid gap-3 lg:grid-cols-2">
        {items.map((item, index) => (
          <li key={item.series.id}>
            <Link
              aria-label={`Reprendre ${item.series.title} au chapitre ${item.nextChapter.numberLabel}`}
              className="group grid min-h-36 grid-cols-[5.5rem_minmax(0,1fr)] gap-4 rounded-2xl border bg-card p-3 transition hover:border-primary/35 hover:shadow-sm sm:grid-cols-[6rem_minmax(0,1fr)]"
              href={seriesHref(item.series.slug, item.nextChapter.id)}
            >
              <CoverImage
                alt={`Couverture de ${item.series.title}`}
                className="aspect-[2/3] w-full rounded-xl"
                priority={index === 0}
                sizes="(max-width: 768px) 96px, 110px"
                src={item.series.coverUrl}
              />
              <div className="flex min-w-0 flex-col py-1">
                <p className="truncate font-bold">{item.series.title}</p>
                <p className="mt-1 text-sm font-semibold text-primary">
                  Chapitre {item.nextChapter.numberLabel}
                </p>
                <div className="mt-auto">
                  <div className="mb-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                    <span>
                      {item.progress.read} / {item.progress.total} lus
                    </span>
                    <span>{item.progress.percentage}%</span>
                  </div>
                  <ProgressBar value={item.progress.percentage} />
                  <span className="mt-3 inline-flex min-h-8 items-center gap-1 text-sm font-bold group-hover:text-primary">
                    Reprendre
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </span>
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PlannedSection({ items }: { items: HomeDashboard["planned"] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="planned-title">
      <div className="rounded-2xl bg-secondary/70 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-card text-primary">
            <BookOpenCheck aria-hidden="true" className="size-5" />
          </span>
          <div>
            <h2 className="font-bold" id="planned-title">
              Prêt à commencer ?
            </h2>
            <p className="text-sm text-muted-foreground">
              Choisissez une série de votre liste À lire.
            </p>
          </div>
        </div>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {items.map((item) => (
            <li key={item.series.id}>
              <Link
                className="flex min-h-16 items-center gap-3 rounded-xl bg-card p-2.5 transition hover:bg-background"
                href={seriesHref(item.series.slug)}
              >
                <CoverImage
                  alt={`Couverture de ${item.series.title}`}
                  className="h-12 w-8 shrink-0 rounded-md"
                  sizes="32px"
                  src={item.series.coverUrl}
                />
                <span className="min-w-0 flex-1 truncate text-sm font-bold">
                  {item.series.title}
                </span>
                <ArrowRight
                  aria-hidden="true"
                  className="size-4 text-muted-foreground"
                />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function NewChaptersSection({
  items,
}: {
  items: HomeDashboard["newChapters"];
}) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="new-chapters-title">
      <SectionHeader
        href="/activity?scope=following"
        linkLabel="Voir tout"
        title="Nouveaux chapitres"
      />
      <ul className="mt-3 divide-y border-y">
        {items.map((item) => {
          const chapterRange =
            item.firstChapter.id === item.lastChapter.id
              ? `Chapitre ${item.firstChapter.numberLabel}`
              : `Chapitres ${item.firstChapter.numberLabel} → ${item.lastChapter.numberLabel}`;
          return (
            <li key={item.series.id}>
              <Link
                aria-label={`${item.series.title}, ${item.count} nouveau${item.count > 1 ? "x" : ""} chapitre${item.count > 1 ? "s" : ""}`}
                className="group flex min-h-20 items-center gap-3 py-3"
                href={seriesHref(item.series.slug, item.firstChapter.id)}
              >
                <CoverImage
                  alt={`Couverture de ${item.series.title}`}
                  className="h-16 w-11 shrink-0 rounded-lg"
                  sizes="44px"
                  src={item.series.coverUrl}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-bold">
                      {item.series.title}
                    </p>
                    <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[0.6875rem] font-bold text-primary">
                      {item.count} nouveau{item.count > 1 ? "x" : ""}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {chapterRange}
                  </p>
                </div>
                <ArrowRight
                  aria-hidden="true"
                  className="size-5 shrink-0 text-muted-foreground transition group-hover:text-primary"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function UpToDateSection({ items }: { items: HomeDashboard["upToDate"] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="up-to-date-title">
      <div className="flex items-center gap-2">
        <CheckCircle2 aria-hidden="true" className="size-5 text-emerald-700" />
        <h2
          className="text-xl font-bold tracking-[-0.025em]"
          id="up-to-date-title"
        >
          À jour
        </h2>
      </div>
      <ul className="scrollbar-none -mx-4 mt-3 flex snap-x gap-3 overflow-x-auto px-4 pb-2 min-[390px]:-mx-5 min-[390px]:px-5 sm:mx-0 sm:grid sm:grid-cols-4 sm:px-0 lg:grid-cols-6 xl:grid-cols-8">
        {items.map((item) => (
          <li
            className="w-24 shrink-0 snap-start sm:w-auto"
            key={item.series.id}
          >
            <Link className="group block" href={seriesHref(item.series.slug)}>
              <CoverImage
                alt={`Couverture de ${item.series.title}`}
                className="aspect-[2/3] w-full rounded-xl"
                sizes="96px"
                src={item.series.coverUrl}
              />
              <p className="mt-2 line-clamp-2 text-xs font-bold leading-4 group-hover:text-primary">
                {item.series.title}
              </p>
              <p className="mt-0.5 text-[0.6875rem] text-emerald-700">À jour</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RecentlyReadSection({
  items,
}: {
  items: HomeDashboard["recentlyRead"];
}) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="recently-read-title">
      <div className="flex items-center gap-2">
        <Clock3 aria-hidden="true" className="size-5 text-muted-foreground" />
        <h2
          className="text-xl font-bold tracking-[-0.025em]"
          id="recently-read-title"
        >
          Récemment lus
        </h2>
      </div>
      <ul className="mt-3 divide-y border-y">
        {items.map((item) => (
          <li key={item.series.id}>
            <Link
              className="group flex min-h-16 items-center gap-3 py-2.5"
              href={seriesHref(item.series.slug, item.lastReadChapter.id)}
            >
              <CoverImage
                alt={`Couverture de ${item.series.title}`}
                className="h-12 w-8 shrink-0 rounded-md"
                sizes="32px"
                src={item.series.coverUrl}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold group-hover:text-primary">
                  {item.series.title}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Chapitre {item.lastReadChapter.numberLabel}
                </p>
              </div>
              <time
                className="shrink-0 text-xs text-muted-foreground"
                dateTime={item.readAt}
              >
                {relativeTime(item.readAt)}
              </time>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function EmptyHome() {
  return (
    <section className="mt-8 rounded-3xl bg-secondary/70 px-5 py-10 text-center sm:px-8">
      <span className="mx-auto grid size-12 place-items-center rounded-full bg-card text-primary">
        <Compass aria-hidden="true" className="size-6" />
      </span>
      <h2 className="mt-4 text-xl font-bold">Commencez votre suivi</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        Trouvez un manga, manhwa ou manhua, ajoutez-le à votre bibliothèque et
        reprenez toujours au bon chapitre.
      </p>
      <Button asChild className="mt-5 h-11 rounded-xl">
        <Link href="/explore">
          Explorer les séries
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </Button>
    </section>
  );
}

export function HomePage() {
  const home = useQuery({
    queryKey: homeKeys.dashboard,
    queryFn: getHome,
    staleTime: 45_000,
  });

  if (home.isPending) return <HomeLoading />;
  if (home.isError || !home.data) {
    return (
      <div
        className="mx-auto max-w-xl rounded-2xl bg-rose-50 px-6 py-9 text-center text-rose-800"
        role="alert"
      >
        <RefreshCw aria-hidden="true" className="mx-auto size-6" />
        <h1 className="mt-3 text-lg font-bold">Accueil indisponible</h1>
        <p className="mt-1 text-sm">
          Nous n’avons pas pu charger vos prochaines lectures.
        </p>
        <Button
          className="mt-5"
          onClick={() => void home.refetch()}
          variant="outline"
        >
          Réessayer
        </Button>
      </div>
    );
  }

  return <HomeDashboardView dashboard={home.data.data} />;
}

export function HomeDashboardView({ dashboard }: { dashboard: HomeDashboard }) {
  const showPlanned =
    dashboard.continueReading.length === 0 && dashboard.planned.length > 0;
  const allCaughtUp =
    dashboard.continueReading.length === 0 &&
    dashboard.newChapters.length === 0 &&
    dashboard.upToDate.length > 0;

  return (
    <div className="mx-auto max-w-6xl">
      <header className="flex min-h-12 items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
            Dokja
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-[-0.035em] sm:text-3xl">
            Accueil
          </h1>
        </div>
        <NotificationBell />
      </header>

      {dashboard.libraryCount === 0 ? (
        <EmptyHome />
      ) : (
        <div className="mt-6 space-y-9 sm:mt-8 sm:space-y-11">
          <ContinueSection items={dashboard.continueReading} />
          {showPlanned ? <PlannedSection items={dashboard.planned} /> : null}
          {allCaughtUp ? (
            <div className="flex items-start gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-emerald-900">
              <Sparkles aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              <div>
                <p className="text-sm font-bold">Tout est à jour</p>
                <p className="mt-0.5 text-xs leading-5 text-emerald-800">
                  Vous avez rattrapé toutes vos lectures en cours.
                </p>
              </div>
            </div>
          ) : null}
          <NewChaptersSection items={dashboard.newChapters} />
          <UpToDateSection items={dashboard.upToDate} />
          <RecentlyReadSection items={dashboard.recentlyRead} />
        </div>
      )}
    </div>
  );
}

export function HomeLoading() {
  return (
    <div
      aria-label="Accueil en cours de chargement"
      className="mx-auto max-w-6xl"
      role="status"
    >
      <div className="flex items-center justify-between">
        <div>
          <Skeleton className="h-3 w-14" />
          <Skeleton className="mt-2 h-8 w-28" />
        </div>
        <Skeleton className="size-11 rounded-xl" />
      </div>
      <Skeleton className="mt-8 h-7 w-40" />
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {[0, 1].map((item) => (
          <div
            className="grid h-40 grid-cols-[5.5rem_minmax(0,1fr)] gap-4 rounded-2xl border bg-card p-3"
            key={item}
          >
            <Skeleton className="h-full rounded-xl" />
            <div className="py-2">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="mt-3 h-4 w-24" />
              <Skeleton className="mt-10 h-1.5 w-full" />
              <Skeleton className="mt-3 h-4 w-20" />
            </div>
          </div>
        ))}
      </div>
      <Skeleton className="mt-10 h-6 w-44" />
      <div className="mt-3 divide-y border-y">
        {[0, 1, 2].map((item) => (
          <div className="flex h-20 items-center gap-3" key={item}>
            <Skeleton className="h-16 w-11 rounded-lg" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ))}
      </div>
    </div>
  );
}
