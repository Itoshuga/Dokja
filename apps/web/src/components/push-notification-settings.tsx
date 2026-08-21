"use client";

import { BellRing, Download, Share2, Smartphone } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  getPushConfig,
  registerPushSubscription,
  unregisterPushSubscription,
} from "@/lib/api";
import {
  isWebPushSupported,
  registerServiceWorker,
  removeStaleAccountSubscription,
  serializePushSubscription,
  urlBase64ToUint8Array,
} from "@/lib/push";

type BeforeInstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type LocalPermission = NotificationPermission | "unsupported";

function isAppleMobileDevice() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function isStandaloneDisplay() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

export function PushNotificationSettings() {
  const [permission, setPermission] =
    useState<LocalPermission>("unsupported");
  const [subscription, setSubscription] =
    useState<PushSubscription | null>(null);
  const [registered, setRegistered] = useState(false);
  const [serverAvailable, setServerAvailable] = useState(true);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshLocalState = useCallback(async () => {
    const supported = isWebPushSupported();
    setPermission(supported ? Notification.permission : "unsupported");
    setIsIOS(isAppleMobileDevice());
    setIsStandalone(isStandaloneDisplay());
    if (!supported) {
      setSubscription(null);
      setRegistered(false);
      return;
    }

    const registration = await registerServiceWorker();
    let current = await registration.pushManager.getSubscription();
    if (current) {
      const owned = await removeStaleAccountSubscription(current);
      if (!owned) current = null;
    }
    setSubscription(current);
    setRegistered(Boolean(current));
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const config = await getPushConfig();
        if (!active) return;
        setServerAvailable(config.data.available);
        await refreshLocalState();
      } catch {
        if (active) {
          setError("Impossible de vérifier l’état des notifications Push.");
        }
      } finally {
        if (active) setPending(false);
      }
    }
    void initialize();

    const onFocus = () => {
      if (!active) return;
      void refreshLocalState().catch(() => undefined);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") onFocus();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [refreshLocalState]);

  useEffect(() => {
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setIsStandalone(true);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function enable() {
    setPending(true);
    setError(null);
    try {
      if (isIOS && !isStandalone) {
        setError(
          "Sur iPhone ou iPad, ajoutez d’abord Dokja à l’écran d’accueil puis ouvrez l’app installée.",
        );
        return;
      }
      const config = await getPushConfig();
      if (!config.data.available || !config.data.publicKey) {
        setServerAvailable(false);
        return;
      }
      let nextPermission = Notification.permission;
      if (nextPermission === "default") {
        nextPermission = await Notification.requestPermission();
      }
      setPermission(nextPermission);
      if (nextPermission !== "granted") return;

      const registration = await registerServiceWorker();
      let current = await registration.pushManager.getSubscription();
      if (current && !(await removeStaleAccountSubscription(current))) {
        current = null;
      }
      const createdHere = !current;
      current ??= await registration.pushManager.subscribe({
        applicationServerKey: urlBase64ToUint8Array(config.data.publicKey),
        userVisibleOnly: true,
      });
      try {
        await registerPushSubscription(serializePushSubscription(current));
      } catch (cause) {
        if (createdHere) await current.unsubscribe().catch(() => false);
        throw cause;
      }
      setSubscription(current);
      setRegistered(true);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Impossible d’activer les notifications Push.",
      );
    } finally {
      setPending(false);
    }
  }

  async function disable() {
    if (!subscription) return;
    setPending(true);
    setError(null);
    const [backend, browser] = await Promise.allSettled([
      unregisterPushSubscription(subscription.endpoint),
      subscription.unsubscribe(),
    ]);
    if (
      backend.status === "fulfilled" ||
      (browser.status === "fulfilled" && browser.value)
    ) {
      setSubscription(null);
      setRegistered(false);
    } else {
      setError("La désactivation a échoué. Réessayez dans un instant.");
    }
    setPending(false);
  }

  async function install() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }

  const enabled =
    permission === "granted" && Boolean(subscription) && registered;

  return (
    <div className="mt-9 space-y-8">
      <section aria-labelledby="notification-settings-title">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
            <BellRing aria-hidden="true" className="size-5" />
          </span>
          <div>
            <h2 className="font-bold" id="notification-settings-title">
              Notifications
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Soyez prévenu quand un nouveau chapitre arrive.
            </p>
          </div>
        </div>

        <div className="mt-5 divide-y border-y">
          <div className="flex min-h-16 items-center justify-between gap-4 py-3">
            <div>
              <p className="text-sm font-semibold">Dans Dokja</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Centre de notifications toujours actif
              </p>
            </div>
            <span className="text-xs font-bold text-emerald-700">Activé</span>
          </div>
          <div className="py-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold">Push sur cet appareil</p>
                <p className="mt-1 max-w-md text-xs leading-5 text-muted-foreground">
                  Reçoit les mêmes alertes de chapitres que Dokja, même lorsque
                  l’application est fermée.
                </p>
              </div>
              {enabled ? (
                <Button
                  disabled={pending}
                  onClick={() => void disable()}
                  variant="outline"
                >
                  Désactiver
                </Button>
              ) : permission !== "denied" && serverAvailable ? (
                <Button
                  disabled={pending || (isIOS && !isStandalone)}
                  onClick={() => void enable()}
                >
                  <Smartphone aria-hidden="true" className="size-4" />
                  {pending ? "Vérification…" : "Activer sur cet appareil"}
                </Button>
              ) : null}
            </div>

            {!serverAvailable ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Le canal Push n’est pas encore configuré sur ce déploiement.
              </p>
            ) : permission === "unsupported" && !(isIOS && !isStandalone) ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Ce navigateur ne prend pas en charge les notifications Web Push.
              </p>
            ) : permission === "denied" ? (
              <p className="mt-3 text-sm text-amber-800">
                Les notifications sont bloquées. Autorisez Dokja dans les
                réglages du navigateur ou du système, puis revenez sur cette page.
              </p>
            ) : isIOS && !isStandalone ? (
              <p className="mt-3 text-sm leading-6 text-amber-800">
                Sur iPhone et iPad, installez Dokja depuis le menu Partager,
                ouvrez l’icône ajoutée à l’écran d’accueil, puis activez le Push
                ici.
              </p>
            ) : enabled ? (
              <p className="mt-3 text-sm text-emerald-700">
                Activé sur cet appareil.
              </p>
            ) : permission === "granted" ? (
              <p className="mt-3 text-sm text-muted-foreground">
                L’autorisation existe, mais cet appareil n’est pas abonné. Vous
                pouvez l’activer à nouveau.
              </p>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                Dokja demandera l’autorisation seulement après votre appui sur le
                bouton.
              </p>
            )}
            {error ? (
              <p className="mt-3 text-sm text-red-700" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      {!isStandalone && (installPrompt || isIOS) ? (
        <section aria-labelledby="install-app-title">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-foreground">
              <Download aria-hidden="true" className="size-5" />
            </span>
            <div>
              <h2 className="font-bold" id="install-app-title">
                Installer Dokja
              </h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Accédez plus vite à votre prochaine lecture.
              </p>
            </div>
          </div>
          <div className="mt-4">
            {installPrompt ? (
              <Button onClick={() => void install()} variant="outline">
                <Download aria-hidden="true" className="size-4" />
                Installer l’application
              </Button>
            ) : isIOS ? (
              <p className="flex max-w-lg items-start gap-2 text-sm leading-6 text-muted-foreground">
                <Share2 aria-hidden="true" className="mt-1 size-4 shrink-0" />
                Touchez Partager, puis « Ajouter à l’écran d’accueil » et laissez
                « Ouvrir comme app » activé lorsqu’il est proposé.
              </p>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
