import { ArrowRight, BookOpen } from "lucide-react";
import Link from "next/link";

import { CoverWall } from "@/components/cover-wall";
import { Button } from "@/components/ui/button";

export function LandingPage({ authenticated }: { authenticated: boolean }) {
  return (
    <main className="overflow-x-clip bg-white">
      <section className="relative isolate min-h-svh overflow-hidden bg-white text-[#191816]">
        <LandingHeader authenticated={authenticated} />

        <div className="landing-hero-content relative z-20 mx-auto flex min-h-svh w-full max-w-6xl flex-col items-center justify-center px-4 pb-[clamp(13rem,29svh,19rem)] pt-24 text-center sm:px-7">
          <p className="inline-flex min-h-8 items-center gap-2 rounded-full border border-black/10 bg-[#fbfaf8] px-3.5 text-[0.6875rem] font-semibold tracking-[0.01em] text-[#625f5a] sm:text-xs">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-primary"
            />
            Le suivi pensé chapitre par chapitre
          </p>

          <h1 className="mt-6 text-[clamp(2.1rem,6vw,4.5rem)] font-bold leading-[0.96] tracking-[-0.055em] text-balance">
            <span className="block whitespace-nowrap">
              Suivez chaque chapitre.
            </span>
            <span className="mt-1 block whitespace-nowrap">
              Ne perdez jamais le fil.
            </span>
          </h1>

          <p className="mt-5 max-w-[34rem] text-sm leading-6 text-[#65615c] sm:text-base sm:leading-7">
            Mangas, manhwas et manhuas.
            <br className="hidden min-[390px]:block" /> Votre progression,
            chapitre après chapitre.
          </p>

          <div className="mt-7 flex w-full flex-col items-stretch justify-center gap-2.5 min-[390px]:w-auto min-[390px]:flex-row">
            <Button
              asChild
              className="h-12 rounded-xl px-6 text-sm font-semibold shadow-sm"
            >
              <Link href={authenticated ? "/home" : "/signup"}>
                {authenticated ? "Ouvrir Dokja" : "Commencer"}
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </Button>
            <Button
              asChild
              className="h-12 rounded-xl border-black/10 bg-white px-6 text-sm font-semibold"
              variant="outline"
            >
              <Link href="/explore">Explorer</Link>
            </Button>
          </div>
        </div>

        <CoverWall />
      </section>
    </main>
  );
}

function LandingHeader({ authenticated }: { authenticated: boolean }) {
  return (
    <header className="absolute inset-x-0 top-0 z-40 px-4 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-7 sm:pt-7 lg:px-8">
      <div className="mx-auto flex max-w-[112rem] items-center justify-between gap-4">
        <Link
          aria-label="Dokja, accueil"
          className="inline-flex min-h-11 items-center gap-2.5 rounded-xl text-sm font-bold tracking-[-0.025em] outline-none"
          href="/"
        >
          <span className="grid size-8 place-items-center rounded-[0.65rem] bg-[#191816] text-white">
            <BookOpen aria-hidden="true" className="size-4" />
          </span>
          <span className="text-base">Dokja</span>
        </Link>

        <nav aria-label="Navigation publique">
          {authenticated ? (
            <Link
              className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-[#35322f] transition-colors hover:bg-[#f5f3f0]"
              href="/home"
            >
              Tableau de bord
            </Link>
          ) : (
            <div className="flex items-center gap-1 sm:gap-2">
              <Link
                className="inline-flex min-h-11 items-center rounded-xl px-2.5 text-sm font-semibold text-[#55514c] transition-colors hover:bg-[#f5f3f0] hover:text-[#191816] sm:px-3"
                href="/login"
              >
                Connexion
              </Link>
              <Link
                className="inline-flex min-h-10 items-center rounded-xl border border-black/10 px-3 text-sm font-semibold text-[#252320] transition-colors hover:bg-[#f5f3f0] sm:px-3.5"
                href="/signup"
              >
                Inscription
              </Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
