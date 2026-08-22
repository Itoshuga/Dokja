"use client";

import { BookOpen, Compass, House, Library, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";
import { NotificationBell } from "@/components/notification-bell";

const navigation = [
  { href: "/home", label: "Accueil", icon: House },
  { href: "/library", label: "Bibliothèque", icon: Library },
  { href: "/explore", label: "Explorer", icon: Compass },
  { href: "/profile", label: "Profil", icon: UserRound },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isHome = pathname === "/home";
  return (
    <div className="min-h-dvh bg-background md:grid md:grid-cols-[13rem_minmax(0,1fr)] lg:grid-cols-[14rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh border-r bg-card px-5 py-7 md:flex md:flex-col lg:px-6">
        <Link className="flex items-center gap-3" href="/home">
          <span className="grid size-9 place-items-center rounded-xl bg-foreground text-background">
            <BookOpen aria-hidden="true" className="size-[1.125rem]" />
          </span>
          <span className="text-lg font-bold tracking-[-0.025em]">Dokja</span>
        </Link>
        <nav aria-label="Navigation principale" className="mt-10">
          <ul className="space-y-1">
            {navigation.map((item) => {
              const active = pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors",
                      active
                        ? "bg-secondary text-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                    href={item.href}
                  >
                    <Icon aria-hidden="true" className="size-5" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <p className="mt-auto text-xs leading-5 text-muted-foreground">
          Trouvez. Suivez. Lisez. Reprenez.
        </p>
      </aside>

      <div className="min-w-0">
        <main className="mx-auto min-h-dvh w-full max-w-[76rem] px-4 pb-[calc(5.75rem+env(safe-area-inset-bottom))] pt-6 min-[390px]:px-5 sm:px-7 sm:pt-8 md:px-9 md:pb-14 lg:px-12 lg:pt-10 xl:px-14">
          {!isHome ? (
            <div className="mb-3 flex justify-end sm:mb-4">
              <NotificationBell />
            </div>
          ) : null}
          {children}
        </main>
      </div>

      <nav
        aria-label="Navigation principale"
        className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/96 px-2 pb-[max(0.45rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-xl md:hidden"
      >
        <ul className="mx-auto grid max-w-md grid-cols-4">
          {navigation.map((item) => {
            const active = pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex min-h-[3.25rem] w-full flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[0.6875rem] font-semibold transition-colors",
                    active
                      ? "text-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  href={item.href}
                >
                  <Icon
                    aria-hidden="true"
                    className="size-[1.2rem]"
                    strokeWidth={active ? 2.4 : 2}
                  />
                  {item.label}
                  {active ? (
                    <span className="absolute inset-x-[42%] -bottom-0.5 h-0.5 rounded-full bg-primary" />
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
