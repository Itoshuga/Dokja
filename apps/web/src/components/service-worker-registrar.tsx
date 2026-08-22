"use client";

import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { useEffect } from "react";

import {
  closeVisibleNotifications,
  registerServiceWorker,
  removeStaleAccountSubscription,
} from "@/lib/push";
import { createClient } from "@/lib/supabase/client";

export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void registerServiceWorker().catch(() => undefined);

    const { data } = createClient().auth.onAuthStateChange(
      (_event: AuthChangeEvent, session: Session | null) => {
        window.setTimeout(() => {
          void (async () => {
            const registration = await registerServiceWorker();
            const subscription =
              await registration.pushManager.getSubscription();
            if (!subscription) return;
            if (session) {
              const owned = await removeStaleAccountSubscription(subscription);
              if (!owned) await closeVisibleNotifications(registration);
            } else {
              await subscription.unsubscribe();
              await closeVisibleNotifications(registration);
            }
          })().catch(() => undefined);
        }, 0);
      },
    );
    return () => data.subscription.unsubscribe();
  }, []);

  return null;
}
