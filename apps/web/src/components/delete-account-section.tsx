"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, LoaderCircle, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ApiError, deleteAccount } from "@/lib/api";
import { detachLocalPush } from "@/lib/push";
import { createClient } from "@/lib/supabase/client";

const CONFIRMATION = "DELETE";
const ONBOARDING_STEP_STORAGE_KEY = "dokja:onboarding-step";

export function DeleteAccountSection({ email }: { email: string | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const submittingRef = useRef(false);
  const titleId = useId();
  const descriptionId = useId();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }, [open]);

  function resetAndRestoreFocus() {
    setOpen(false);
    setPassword("");
    setConfirmation("");
    setError(null);
    triggerRef.current?.focus();
  }

  function closeDialog() {
    if (pending) return;
    const dialog = dialogRef.current;
    if (dialog?.open && typeof dialog.close === "function") dialog.close();
    else {
      dialog?.removeAttribute("open");
      resetAndRestoreFocus();
    }
  }

  async function submitDeletion() {
    if (
      submittingRef.current ||
      !email ||
      !password ||
      confirmation !== CONFIRMATION
    ) {
      return;
    }

    submittingRef.current = true;
    setPending(true);
    setError(null);

    try {
      const supabase = createClient();
      const { data, error: reauthenticationError } =
        await supabase.auth.signInWithPassword({ email, password });
      if (reauthenticationError || !data.session) {
        setError(
          "Le mot de passe n’a pas pu être confirmé. Vérifiez-le puis réessayez.",
        );
        return;
      }

      const localPushCleanup = detachLocalPush().catch(() => undefined);
      await deleteAccount(data.session.access_token);
      queryClient.clear();
      window.localStorage.removeItem(ONBOARDING_STEP_STORAGE_KEY);
      await Promise.allSettled([
        localPushCleanup,
        supabase.auth.signOut({ scope: "local" }),
      ]);
      router.replace("/");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "La suppression n’a pas pu être confirmée. Réessayez sans fermer cette fenêtre.",
      );
    } finally {
      submittingRef.current = false;
      setPending(false);
    }
  }

  const confirmed = Boolean(email && password) && confirmation === CONFIRMATION;

  return (
    <section
      aria-labelledby="danger-zone-title"
      className="mt-12 border-t pt-8"
    >
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-red-700">
        Paramètres du compte
      </p>
      <div className="mt-3 rounded-2xl border border-red-200 bg-red-50/40 p-4 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:p-5">
        <div>
          <h2 className="font-bold" id="danger-zone-title">
            Zone dangereuse
          </h2>
          <p className="mt-1.5 max-w-md text-sm leading-6 text-muted-foreground">
            Supprimez définitivement votre compte et toutes les données
            personnelles qui lui sont associées.
          </p>
        </div>
        <Button
          className="mt-4 h-12 w-full sm:mt-0 sm:w-auto"
          onClick={() => setOpen(true)}
          ref={triggerRef}
          variant="destructive"
        >
          <Trash2 aria-hidden="true" className="size-4" />
          Supprimer le compte
        </Button>
      </div>

      <dialog
        aria-describedby={descriptionId}
        aria-labelledby={titleId}
        className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-3xl border border-border bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/60 sm:inset-0 sm:m-auto sm:max-w-lg sm:rounded-3xl"
        onCancel={(event) => {
          event.preventDefault();
          closeDialog();
        }}
        onClick={(event) => {
          if (event.currentTarget === event.target) closeDialog();
        }}
        onClose={resetAndRestoreFocus}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          closeDialog();
        }}
        ref={dialogRef}
      >
        <form
          className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-7"
          onSubmit={(event) => {
            event.preventDefault();
            void submitDeletion();
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-red-100 text-red-800">
              <AlertTriangle aria-hidden="true" className="size-5" />
            </span>
            <button
              aria-label="Fermer"
              className="grid size-11 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              disabled={pending}
              onClick={closeDialog}
              type="button"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>

          <h2
            className="mt-5 text-2xl font-bold tracking-[-0.035em]"
            id={titleId}
          >
            Supprimer définitivement votre compte ?
          </h2>
          <p
            className="mt-3 text-sm leading-6 text-muted-foreground"
            id={descriptionId}
          >
            Cette action est irréversible. Elle supprime votre compte, votre
            bibliothèque, votre progression, votre historique de lecture, vos
            notifications, vos abonnements aux notifications, votre profil et
            vos préférences. Le catalogue partagé reste disponible aux autres
            lecteurs.
          </p>

          <div className="mt-6 space-y-5">
            <div>
              <label
                className="text-sm font-semibold"
                htmlFor="delete-password"
              >
                Confirmez votre mot de passe
              </label>
              <input
                autoComplete="current-password"
                autoFocus
                className="mt-2 h-12 w-full rounded-xl border bg-background px-4 outline-none focus:border-red-700 focus:ring-4 focus:ring-red-700/10"
                disabled={pending}
                id="delete-password"
                onChange={(event) => setPassword(event.target.value)}
                type="password"
                value={password}
              />
            </div>
            <div>
              <label
                className="text-sm font-semibold"
                htmlFor="delete-confirmation"
              >
                Saisissez <span className="font-mono">DELETE</span> pour
                confirmer
              </label>
              <input
                autoCapitalize="characters"
                autoComplete="off"
                className="mt-2 h-12 w-full rounded-xl border bg-background px-4 font-mono uppercase outline-none focus:border-red-700 focus:ring-4 focus:ring-red-700/10"
                disabled={pending}
                id="delete-confirmation"
                onChange={(event) => setConfirmation(event.target.value)}
                spellCheck={false}
                value={confirmation}
              />
            </div>
          </div>

          {!email ? (
            <p className="mt-4 text-sm text-red-800" role="alert">
              Aucun email n’est associé à ce compte. La réauthentification est
              indisponible.
            </p>
          ) : null}
          {error ? (
            <p
              className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm leading-6 text-red-800"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button
              className="h-12"
              disabled={pending}
              onClick={closeDialog}
              type="button"
              variant="outline"
            >
              Annuler
            </Button>
            <Button
              className="h-12"
              disabled={!confirmed || pending}
              type="submit"
              variant="destructive"
            >
              {pending ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
              ) : (
                <Trash2 aria-hidden="true" className="size-4" />
              )}
              {pending ? "Suppression du compte…" : "Supprimer mon compte"}
            </Button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
