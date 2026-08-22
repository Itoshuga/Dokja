import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  InstallPromptProvider,
  type BeforeInstallPromptEvent,
} from "@/components/install-prompt-provider";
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

function renderSettings() {
  return render(
    <InstallPromptProvider>
      <PushNotificationSettings />
    </InstallPromptProvider>,
  );
}

describe("Push notification settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(browserSubscription.unsubscribe)
      .mockReset()
      .mockResolvedValue(true);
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
    renderSettings();

    const button = await screen.findByRole("button", {
      name: /Activer sur cet appareil/,
    });
    expect(requestPermission).not.toHaveBeenCalled();
    fireEvent.click(button);

    await waitFor(() => expect(requestPermission).toHaveBeenCalledOnce());
    await waitFor(() =>
      expect(registerPushSubscription).toHaveBeenCalledOnce(),
    );
    expect(await screen.findByText("Activé sur cet appareil.")).toBeTruthy();
  });

  it("explains a denied permission instead of repeating the prompt", async () => {
    const requestPermission = setPermission("denied");
    renderSettings();

    expect(
      await screen.findByText(/Les notifications sont bloquées/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Activer sur cet appareil/ }),
    ).toBeNull();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("re-enables a missing subscription without repeating a granted prompt", async () => {
    const requestPermission = setPermission("granted");
    renderSettings();

    fireEvent.click(
      await screen.findByRole("button", {
        name: /Activer sur cet appareil/,
      }),
    );

    await waitFor(() => expect(pushManager.subscribe).toHaveBeenCalledOnce());
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("removes the current device both server-side and in the browser", async () => {
    setPermission("granted");
    pushManager.getSubscription.mockResolvedValue(browserSubscription);
    renderSettings();

    fireEvent.click(await screen.findByRole("button", { name: "Désactiver" }));

    await waitFor(() =>
      expect(unregisterPushSubscription).toHaveBeenCalledWith(
        browserSubscription.endpoint,
      ),
    );
    expect(browserSubscription.unsubscribe).toHaveBeenCalledOnce();
  });

  it("reports unsupported desktop browsers without a broken action", async () => {
    setPermission("default");
    vi.mocked(isWebPushSupported).mockReturnValue(false);
    renderSettings();

    expect(
      await screen.findByText(
        /ne prend pas en charge les notifications Web Push/,
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Activer sur cet appareil/ }),
    ).toBeNull();
  });

  it("refreshes the UI after permission is revoked in browser settings", async () => {
    setPermission("granted");
    pushManager.getSubscription.mockResolvedValue(browserSubscription);
    renderSettings();

    expect(
      await screen.findByRole("button", { name: "Désactiver" }),
    ).toBeTruthy();
    const requestPermission = setPermission("denied");
    act(() => window.dispatchEvent(new Event("focus")));

    expect(
      await screen.findByText(/Les notifications sont bloquées/),
    ).toBeTruthy();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("shows contextual Home Screen instructions on iPhone", async () => {
    setPermission("default");
    vi.mocked(isWebPushSupported).mockReturnValue(false);
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
    );
    renderSettings();

    expect(
      await screen.findByText(/installez Dokja depuis le menu Partager/),
    ).toBeTruthy();
    expect(screen.getByText(/Ajouter à l’écran d’accueil/)).toBeTruthy();
  });

  it("keeps an install prompt captured before the settings page mounts", async () => {
    setPermission("default");
    const view = render(
      <InstallPromptProvider>
        <div>Bibliothèque</div>
      </InstallPromptProvider>,
    );
    const prompt = vi.fn(() => Promise.resolve());
    const event = new Event("beforeinstallprompt") as BeforeInstallPromptEvent;
    Object.defineProperties(event, {
      prompt: { value: prompt },
      userChoice: {
        value: Promise.resolve({ outcome: "accepted" as const }),
      },
    });

    act(() => window.dispatchEvent(event));
    view.rerender(
      <InstallPromptProvider>
        <PushNotificationSettings />
      </InstallPromptProvider>,
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "Installer l’application" }),
    );
    await waitFor(() => expect(prompt).toHaveBeenCalledOnce());
  });
});
