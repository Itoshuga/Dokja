"use client";

import { Check, ChevronDown, MoreHorizontal, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { type LibraryStatus, libraryStatusSchema } from "@/lib/api";
import { libraryStatusLabel } from "@/lib/labels";
import { cn } from "@/lib/utils";

const descriptions: Record<LibraryStatus, string> = {
  READING: "Lecture active · reprise et alertes activées",
  PLANNED: "À commencer plus tard · alertes coupées",
  PAUSED: "Progression conservée · alertes coupées",
  COMPLETED: "Lecture terminée · alertes coupées",
  DROPPED: "Lecture abandonnée · alertes coupées",
};

export function LibraryStatusSheet({
  currentStatus,
  disabled = false,
  compact = false,
  onRemove,
  onStatusChange,
}: {
  currentStatus: LibraryStatus;
  disabled?: boolean;
  compact?: boolean;
  onRemove?: (() => void) | undefined;
  onStatusChange: (status: LibraryStatus) => void;
}) {
  const [open, setOpen] = useState(false);
  const firstAction = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    firstAction.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <Button
        aria-haspopup="dialog"
        aria-label={
          compact
            ? `Modifier le statut (${libraryStatusLabel(currentStatus)})`
            : undefined
        }
        className={cn(
          compact
            ? "size-10 shrink-0 rounded-xl p-0"
            : "h-10 rounded-xl px-3.5 text-xs sm:text-sm",
        )}
        disabled={disabled}
        onClick={() => setOpen(true)}
        variant="outline"
      >
        {compact ? (
          <MoreHorizontal aria-hidden="true" className="size-4" />
        ) : (
          <>
            {libraryStatusLabel(currentStatus)}
            <ChevronDown aria-hidden="true" className="size-4" />
          </>
        )}
      </Button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
          <button
            aria-label="Fermer le sélecteur de statut"
            className="absolute inset-0 bg-foreground/35 backdrop-blur-[2px]"
            onClick={() => setOpen(false)}
            type="button"
          />
          <section
            aria-labelledby="library-status-title"
            aria-modal="true"
            className="relative z-10 max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-md sm:rounded-3xl sm:p-5"
            role="dialog"
          >
            <div className="flex items-center justify-between gap-4 px-1">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
                  Ma bibliothèque
                </p>
                <h2
                  className="mt-1 text-xl font-bold tracking-[-0.025em]"
                  id="library-status-title"
                >
                  Changer le statut
                </h2>
              </div>
              <Button
                aria-label="Fermer"
                className="size-10 rounded-xl p-0"
                onClick={() => setOpen(false)}
                variant="ghost"
              >
                <X aria-hidden="true" className="size-4" />
              </Button>
            </div>

            <div className="mt-4 grid gap-1" role="radiogroup">
              {libraryStatusSchema.options.map((status, index) => (
                <button
                  aria-checked={currentStatus === status}
                  className={cn(
                    "flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 text-left outline-none transition hover:bg-secondary focus-visible:ring-4 focus-visible:ring-primary/15",
                    currentStatus === status && "bg-primary/8",
                  )}
                  key={status}
                  onClick={() => {
                    if (status !== currentStatus) onStatusChange(status);
                    setOpen(false);
                  }}
                  ref={index === 0 ? firstAction : undefined}
                  role="radio"
                  type="button"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">
                      {libraryStatusLabel(status)}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {descriptions[status]}
                    </span>
                  </span>
                  {currentStatus === status ? (
                    <Check aria-hidden="true" className="size-4 text-primary" />
                  ) : null}
                </button>
              ))}
            </div>

            {onRemove ? (
              <div className="mt-3 border-t pt-3">
                <button
                  className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 text-left text-sm font-bold text-rose-700 transition hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-rose-100"
                  onClick={() => {
                    onRemove();
                    setOpen(false);
                  }}
                  type="button"
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                  Retirer de la bibliothèque
                </button>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}
    </>
  );
}
