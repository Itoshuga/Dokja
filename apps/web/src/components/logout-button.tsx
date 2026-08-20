"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

export function LogoutButton() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);

  async function logout() {
    setPending(true);
    await createClient().auth.signOut();
    queryClient.clear();
    router.replace("/login");
    router.refresh();
  }

  return (
    <Button
      className="h-12 w-full sm:w-auto"
      disabled={pending}
      onClick={() => void logout()}
      variant="outline"
    >
      <LogOut aria-hidden="true" className="size-4" />
      {pending ? "Déconnexion…" : "Se déconnecter"}
    </Button>
  );
}
