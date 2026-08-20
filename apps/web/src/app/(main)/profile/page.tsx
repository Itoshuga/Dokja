import { Mail, UserRound } from "lucide-react";
import { redirect } from "next/navigation";

import { LogoutButton } from "@/components/logout-button";
import { createClient } from "@/lib/supabase/server";

export default async function ProfilePage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");

  return (
    <div className="mx-auto max-w-2xl">
      <p className="text-sm font-semibold text-primary">Votre compte</p>
      <h1 className="mt-2 text-3xl font-bold tracking-[-0.035em] sm:text-4xl">
        Profil
      </h1>
      <section className="mt-8 rounded-[1.75rem] border bg-card p-5 sm:p-7">
        <span className="grid size-14 place-items-center rounded-2xl bg-secondary">
          <UserRound aria-hidden="true" className="size-6" />
        </span>
        <div className="mt-5 flex min-w-0 items-center gap-3 text-muted-foreground">
          <Mail aria-hidden="true" className="size-4 shrink-0" />
          <p className="truncate text-sm font-medium text-foreground">
            {data.user.email ?? "Email indisponible"}
          </p>
        </div>
        <div className="mt-7 border-t pt-5">
          <LogoutButton />
        </div>
      </section>
    </div>
  );
}
