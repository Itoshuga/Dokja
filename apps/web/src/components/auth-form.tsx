"use client";

import { LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(
    searchParams.get("error")
      ? "Le lien de confirmation n’est plus valide."
      : null,
  );
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setNotice(null);
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const supabase = createClient();

    const result =
      mode === "login"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({
            email,
            password,
            options: {
              emailRedirectTo: `${window.location.origin}/auth/callback`,
            },
          });

    setPending(false);
    if (result.error) {
      setError(
        mode === "login"
          ? "Email ou mot de passe incorrect."
          : "Impossible de créer ce compte. Vérifiez les informations saisies.",
      );
      return;
    }

    if (mode === "signup" && !result.data.session) {
      setNotice("Consultez votre boîte mail pour confirmer votre compte.");
      return;
    }

    const destination = searchParams.get("next") ?? "/library";
    router.replace(destination.startsWith("/") ? destination : "/library");
    router.refresh();
  }

  const isLogin = mode === "login";
  return (
    <form className="mt-8 space-y-5" onSubmit={(event) => void submit(event)}>
      <div className="space-y-2">
        <label className="text-sm font-semibold" htmlFor="email">
          Email
        </label>
        <input
          autoComplete="email"
          className="h-12 w-full rounded-2xl border bg-card px-4 text-base outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
          id="email"
          name="email"
          placeholder="vous@exemple.fr"
          required
          type="email"
        />
      </div>
      <div className="space-y-2">
        <label className="text-sm font-semibold" htmlFor="password">
          Mot de passe
        </label>
        <input
          autoComplete={isLogin ? "current-password" : "new-password"}
          className="h-12 w-full rounded-2xl border bg-card px-4 text-base outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
          id="password"
          minLength={8}
          name="password"
          required
          type="password"
        />
      </div>
      {error ? (
        <p
          className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700"
          role="alert"
        >
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          role="status"
        >
          {notice}
        </p>
      ) : null}
      <Button
        className="h-12 w-full rounded-2xl"
        disabled={pending}
        type="submit"
      >
        {pending ? (
          <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
        ) : null}
        {isLogin ? "Se connecter" : "Créer mon compte"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        {isLogin ? "Pas encore de compte ?" : "Déjà un compte ?"}{" "}
        <Link
          className="font-semibold text-foreground underline underline-offset-4"
          href={isLogin ? "/signup" : "/login"}
        >
          {isLogin ? "S’inscrire" : "Se connecter"}
        </Link>
      </p>
    </form>
  );
}
