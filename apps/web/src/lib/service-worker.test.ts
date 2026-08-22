import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

type WorkerEvent = {
  data?: { json(): unknown };
  notification?: {
    close(): void;
    data?: { notificationId?: string; url?: string };
  };
  waitUntil(promise: Promise<unknown>): void;
};

function serviceWorkerHarness() {
  const listeners = new Map<string, (event: WorkerEvent) => void>();
  const showNotification = vi.fn(() => Promise.resolve());
  const openWindow = vi.fn(() => Promise.resolve());
  const client = {
    url: "https://dokja.example/library",
    navigate: vi.fn(() => Promise.resolve()),
    focus: vi.fn(() => Promise.resolve()),
  };
  const self = {
    location: { origin: "https://dokja.example" },
    registration: { showNotification },
    clients: {
      matchAll: vi.fn(() => Promise.resolve([client])),
      openWindow,
    },
    addEventListener: (name: string, listener: (event: WorkerEvent) => void) =>
      listeners.set(name, listener),
  };
  const source = readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8");
  runInNewContext(source, { self, URL });
  return { client, listeners, openWindow, self, showNotification };
}

describe("deployed service worker", () => {
  it("turns one grouped push event into one system notification", async () => {
    const harness = serviceWorkerHarness();
    let pending: Promise<unknown> = Promise.resolve();
    harness.listeners.get("push")?.({
      data: {
        json: () => ({
          title: "Solo Leveling",
          body: "Les chapitres 201, 202, 203 sont disponibles.",
          notificationId: "00000000-0000-4000-8000-000000000099",
          seriesId: "00000000-0000-4000-8000-000000000001",
          url: "/series/solo-leveling?chapter=00000000-0000-4000-8000-000000000201",
        }),
      },
      waitUntil: (promise) => {
        pending = promise;
      },
    });
    await pending;

    expect(harness.showNotification).toHaveBeenCalledTimes(1);
    expect(harness.showNotification).toHaveBeenCalledWith(
      "Solo Leveling",
      expect.objectContaining({
        body: expect.stringContaining("201, 202, 203"),
        tag: "series:00000000-0000-4000-8000-000000000001",
      }),
    );
  });

  it("focuses an existing app window on a safe chapter deep link", async () => {
    const harness = serviceWorkerHarness();
    let pending: Promise<unknown> = Promise.resolve();
    const close = vi.fn();
    harness.listeners.get("notificationclick")?.({
      notification: {
        close,
        data: {
          notificationId: "00000000-0000-4000-8000-000000000099",
          url: "/series/solo-leveling?chapter=chapter-id",
        },
      },
      waitUntil: (promise) => {
        pending = promise;
      },
    });
    await pending;

    expect(close).toHaveBeenCalled();
    expect(harness.client.navigate).toHaveBeenCalledWith(
      "https://dokja.example/series/solo-leveling?chapter=chapter-id&notification=00000000-0000-4000-8000-000000000099",
    );
    expect(harness.client.focus).toHaveBeenCalled();
    expect(harness.openWindow).not.toHaveBeenCalled();
  });

  it("never opens an external URL from a push payload", async () => {
    const harness = serviceWorkerHarness();
    harness.self.clients.matchAll = vi.fn(() => Promise.resolve([]));
    let pending: Promise<unknown> = Promise.resolve();
    harness.listeners.get("notificationclick")?.({
      notification: {
        close: vi.fn(),
        data: { url: "https://attacker.example/phishing" },
      },
      waitUntil: (promise) => {
        pending = promise;
      },
    });
    await pending;

    expect(harness.openWindow).toHaveBeenCalledWith(
      "https://dokja.example/notifications",
    );
  });
});
