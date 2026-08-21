const FALLBACK_URL = "/notifications";
const ALLOWED_PATHS = ["/notifications", "/series/"];

function safeAppUrl(candidate) {
  try {
    const url = new URL(candidate || FALLBACK_URL, self.location.origin);
    const allowed = ALLOWED_PATHS.some((path) =>
      path.endsWith("/") ? url.pathname.startsWith(path) : url.pathname === path,
    );
    return url.origin === self.location.origin && allowed
      ? url.href
      : new URL(FALLBACK_URL, self.location.origin).href;
  } catch {
    return new URL(FALLBACK_URL, self.location.origin).href;
  }
}

function notificationFromPush(event) {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }
  const title =
    typeof payload.title === "string" ? payload.title.slice(0, 160) : "Dokja";
  const body =
    typeof payload.body === "string"
      ? payload.body.slice(0, 300)
      : "Un nouveau chapitre est disponible.";
  const seriesId =
    typeof payload.seriesId === "string" ? payload.seriesId : "unknown";
  return {
    title,
    options: {
      body,
      icon: "/icons/dokja-192.png",
      badge: "/icons/dokja-badge-96.png",
      tag: `series:${seriesId}`,
      data: {
        notificationId:
          typeof payload.notificationId === "string"
            ? payload.notificationId
            : null,
        url: safeAppUrl(payload.url),
      },
    },
  };
}

self.addEventListener("push", (event) => {
  const notification = notificationFromPush(event);
  event.waitUntil(
    self.registration.showNotification(notification.title, notification.options),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = safeAppUrl(event.notification.data?.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of windows) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        if ("navigate" in client) await client.navigate(targetUrl);
        await client.focus();
        return;
      }
      await self.clients.openWindow(targetUrl);
    })(),
  );
});

self.__dokjaPush = { notificationFromPush, safeAppUrl };
