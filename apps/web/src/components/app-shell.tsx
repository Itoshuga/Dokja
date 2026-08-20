"use client";

import { BookOpen, Compass, Library, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const navigation = [
  { href: "/library", label: "Bibliothèque", icon: Library },
  { href: "/explore", label: "Explorer", icon: Compass },
  { href: "/profile", label: "Profil", icon: UserRound },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="min-h-dvh bg-background md:bg-stone-100 md:p-5 lg:p-8">
      <div className="mx-auto flex min-h-dvh w-full max-w-7xl overflow-hidden bg-background md:min-h-[calc(100dvh-2.5rem)] md:rounded-[2rem] md:border md:shadow-sm lg:min-h-[calc(100dvh-4rem)]">
        <aside className="hidden w-64 shrink-0 border-r bg-card p-5 md:flex md:flex-col lg:w-72 lg:p-7">
          <Link className="flex items-center gap-3" href="/explore">
            <span className="grid size-11 place-items-center rounded-2xl bg-foreground text-background">
              <BookOpen aria-hidden="true" className="size-5" />
            </span>
            <span className="text-xl font-bold tracking-tight">Dokja</span>
          </Link>
          <nav aria-label="Navigation principale" className="mt-12">
            <ul className="space-y-2">
              {navigation.map((item) => {
                const active = pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex min-h-12 items-center gap-3 rounded-2xl px-4 text-sm font-semibold transition-colors",
                        active
                          ? "bg-foreground text-background"
                          : "text-muted-foreground hover:bg-secondary hover:text-foreground",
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

        <div className="min-w-0 flex-1">
          <main className="mx-auto min-h-full w-full max-w-5xl px-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-6 sm:px-7 sm:pt-8 md:px-10 md:pb-12 lg:px-14 lg:pt-12">
            {children}
          </main>
        </div>

        <nav
          aria-label="Navigation principale"
          className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/95 px-3 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur md:hidden"
        >
          <ul className="mx-auto grid max-w-md grid-cols-3 gap-1">
            {navigation.map((item) => {
              const active = pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-12 w-full flex-col items-center justify-center gap-1 rounded-2xl px-2 text-xs font-semibold transition-colors",
                      active
                        ? "bg-secondary text-foreground"
                        : "text-muted-foreground",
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
      </div>
    </div>
  );
}
