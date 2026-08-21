"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { detachPushBeforeLogout } from "@/lib/push";

export function LogoutButton() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function logout() {
    setPending(true);
    setError(null);
    const safeToLogout = await detachPushBeforeLogout().catch(() => false);
    if (!safeToLogout) {
      setError(
        "Impossible de détacher les notifications de cet appareil. Réessayez avant de vous déconnecter.",
      );
      setPending(false);
      return;
    }
    await createClient().auth.signOut();
    queryClient.clear();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div>
      <Button
        className="h-12 w-full sm:w-auto"
        disabled={pending}
        onClick={() => void logout()}
        variant="outline"
      >
        <LogOut aria-hidden="true" className="size-4" />
        {pending ? "Déconnexion…" : "Se déconnecter"}
      </Button>
      {error ? (
        <p className="mt-2 max-w-md text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
