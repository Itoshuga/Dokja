import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PushNotificationSettings } from "@/components/push-notification-settings";
import {
  getPushConfig,
  registerPushSubscription,
  unregisterPushSubscription,
} from "@/lib/api";
import {
  isWebPushSupported,
  registerServiceWorker,
  removeStaleAccountSubscription,
} from "@/lib/push";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    getPushConfig: vi.fn(),
    registerPushSubscription: vi.fn(),
    unregisterPushSubscription: vi.fn(),
  };
});

vi.mock("@/lib/push", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/push")>();
  return {
    ...actual,
    isWebPushSupported: vi.fn(),
    registerServiceWorker: vi.fn(),
    removeStaleAccountSubscription: vi.fn(),
  };
});

const browserSubscription = {
  endpoint: "https://push.example.test/device",
  unsubscribe: vi.fn(() => Promise.resolve(true)),
  toJSON: () => ({
    endpoint: "https://push.example.test/device",
    expirationTime: null,
    keys: {
      auth: "abcdefghijklmnopqrstuv",
      p256dh:
        "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
    },
  }),
} as unknown as PushSubscription;

const pushManager = {
  getSubscription: vi.fn<() => Promise<PushSubscription | null>>(),
  subscribe: vi.fn<() => Promise<PushSubscription>>(),
};

function setPermission(
  permission: NotificationPermission,
  requestPermission = vi.fn(() => Promise.resolve(permission)),
) {
  Object.defineProperty(window, "Notification", {
    configurable: true,
    value: { permission, requestPermission },
  });
  Object.defineProperty(globalThis, "Notification", {
    configurable: true,
    value: window.Notification,
  });
  return requestPermission;
}

describe("Push notification settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({ matches: false })),
    });
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 Chrome/140",
    );
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    Object.defineProperty(navigator, "maxTouchPoints", {
      configurable: true,
      value: 0,
    });
    vi.mocked(isWebPushSupported).mockReturnValue(true);
    vi.mocked(getPushConfig).mockResolvedValue({
      data: { available: true, publicKey: "AQIDBA" },
    });
    pushManager.getSubscription.mockResolvedValue(null);
    pushManager.subscribe.mockResolvedValue(browserSubscription);
    vi.mocked(registerServiceWorker).mockResolvedValue({
      pushManager,
    } as unknown as ServiceWorkerRegistration);
    vi.mocked(removeStaleAccountSubscription).mockResolvedValue(true);
    vi.mocked(registerPushSubscription).mockResolvedValue({
      data: {
        id: "00000000-0000-4000-8000-000000000001",
        subscribed: true,
        created: true,
      },
    });
    vi.mocked(unregisterPushSubscription).mockResolvedValue({
      data: { subscribed: false, removed: true },
    });
  });

  it("does not request permission before the explicit enable action", async () => {
    const requestPermission = setPermission(
      "default",
      vi.fn(() => Promise.resolve("granted" as const)),
    );
    render(<PushNotificationSettings />);

    const button = await screen.findByRole("button", {
      name: /Activer sur cet appareil/,
    });
    expect(requestPermission).not.toHaveBeenCalled();
    fireEvent.click(button);

    await waitFor(() => expect(requestPermission).toHaveBeenCalledOnce());
    await waitFor(() =>
      expect(registerPushSubscription).toHaveBeenCalledOnce(),
    );
    expect(
      await screen.findByText("Activé sur cet appareil."),
    ).toBeTruthy();
  });

  it("explains a denied permission instead of repeating the prompt", async () => {
    const requestPermission = setPermission("denied");
    render(<PushNotificationSettings />);

    expect(
      await screen.findByText(/Les notifications sont bloquées/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Activer sur cet appareil/ }),
    ).toBeNull();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("shows contextual Home Screen instructions on iPhone", async () => {
    setPermission("default");
    vi.mocked(isWebPushSupported).mockReturnValue(false);
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
    );
    render(<PushNotificationSettings />);

    expect(
      await screen.findByText(/installez Dokja depuis le menu Partager/),
    ).toBeTruthy();
    expect(screen.getByText(/Ajouter à l’écran d’accueil/)).toBeTruthy();
  });
});
