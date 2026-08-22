import { Mail } from "lucide-react";
import { redirect } from "next/navigation";

import { LogoutButton } from "@/components/logout-button";
import { DeleteAccountSection } from "@/components/delete-account-section";
import { PushNotificationSettings } from "@/components/push-notification-settings";
import { createClient } from "@/lib/supabase/server";

export default async function ProfilePage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");

  return (
    <div className="mx-auto max-w-2xl">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
        Compte
      </p>
      <h1 className="mt-2 text-[2rem] font-bold tracking-[-0.04em] sm:text-4xl">
        Profil
      </h1>
      <section className="mt-9">
        <div className="flex items-center gap-4">
          <span className="grid size-16 shrink-0 place-items-center rounded-full bg-primary/10 text-xl font-bold text-primary">
            {(data.user.email?.[0] ?? "D").toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="font-bold">Votre compte Dokja</p>
            <p className="mt-1 truncate text-sm text-muted-foreground">
              Vos lectures restent synchronisées avec ce compte.
            </p>
          </div>
        </div>
        <div className="mt-9 border-y py-1">
          <div className="flex min-h-14 min-w-0 items-center gap-3">
            <Mail
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">Email</p>
              <p className="mt-0.5 truncate text-sm font-semibold">
                {data.user.email ?? "Email indisponible"}
              </p>
            </div>
          </div>
        </div>
        <PushNotificationSettings />
        <div className="mt-6">
          <LogoutButton />
        </div>
        <DeleteAccountSection email={data.user.email ?? null} />
      </section>
    </div>
  );
}
