import {
  getPushSubscriptionStatus,
  unregisterPushSubscription,
  type BrowserPushSubscription,
} from "@/lib/api";

export const SERVICE_WORKER_PATH = "/sw.js";

export function isWebPushSupported() {
  return (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function registerServiceWorker() {
  return navigator.serviceWorker.register(SERVICE_WORKER_PATH, {
    scope: "/",
    updateViaCache: "none",
  });
}

export function urlBase64ToUint8Array(value: string) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = `${value}${padding}`.replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

export function serializePushSubscription(
  subscription: PushSubscription,
): BrowserPushSubscription {
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.auth || !json.keys.p256dh) {
    throw new Error(
      "L’abonnement Push retourné par le navigateur est incomplet.",
    );
  }
  return {
    endpoint: json.endpoint,
    ...(json.expirationTime === undefined
      ? {}
      : { expirationTime: json.expirationTime }),
    keys: { auth: json.keys.auth, p256dh: json.keys.p256dh },
  };
}

export async function removeStaleAccountSubscription(
  subscription: PushSubscription,
) {
  const status = await getPushSubscriptionStatus(subscription.endpoint);
  if (status.data.subscribedThisDevice) return true;
  await subscription.unsubscribe();
  return false;
}

export async function closeVisibleNotifications(
  registration: ServiceWorkerRegistration,
) {
  const notifications = await registration.getNotifications();
  for (const notification of notifications) notification.close();
}

export async function detachLocalPush(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration("/");
  if (!registration) return;
  const subscription = await registration.pushManager.getSubscription();
  await subscription?.unsubscribe();
  await closeVisibleNotifications(registration);
}

export async function detachPushBeforeLogout(): Promise<boolean> {
  if (!isWebPushSupported()) return true;
  const registration = await navigator.serviceWorker.getRegistration("/");
  if (!registration) return true;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    await closeVisibleNotifications(registration);
    return true;
  }

  const [backend, browser] = await Promise.allSettled([
    unregisterPushSubscription(subscription.endpoint),
    subscription.unsubscribe(),
  ]);
  await closeVisibleNotifications(registration);
  const backendSafe = backend.status === "fulfilled";
  const browserSafe = browser.status === "fulfilled" && browser.value;
  return backendSafe || browserSafe;
}
