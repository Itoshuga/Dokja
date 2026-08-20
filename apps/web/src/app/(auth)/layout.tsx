import { BookOpen } from "lucide-react";
import Link from "next/link";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="grid min-h-dvh place-items-center bg-stone-100 px-5 py-10">
      <div className="w-full max-w-md rounded-[2rem] border bg-background p-6 shadow-sm sm:p-9">
        <Link className="inline-flex items-center gap-3" href="/explore">
          <span className="grid size-11 place-items-center rounded-2xl bg-foreground text-background">
            <BookOpen aria-hidden="true" className="size-5" />
          </span>
          <span className="text-xl font-bold tracking-tight">Dokja</span>
        </Link>
        {children}
      </div>
    </main>
  );
}
