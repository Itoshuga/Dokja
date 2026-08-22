import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  getPushSubscriptionStatus,
  unregisterPushSubscription,
} from "@/lib/api";
import {
  detachPushBeforeLogout,
  removeStaleAccountSubscription,
} from "@/lib/push";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    getPushSubscriptionStatus: vi.fn(),
    unregisterPushSubscription: vi.fn(),
  };
});

describe("shared-browser Push safety", () => {
  const close = vi.fn();
  const unsubscribe = vi.fn(() => Promise.resolve(true));
  const subscription = {
    endpoint: "https://push.example.test/device",
    unsubscribe,
  } as unknown as PushSubscription;
  const registration = {
    pushManager: {
      getSubscription: vi.fn(() => Promise.resolve(subscription)),
    },
    getNotifications: vi.fn(() => Promise.resolve([{ close }])),
  } as unknown as ServiceWorkerRegistration;

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "PushManager", {
      configurable: true,
      value: function PushManager() {},
    });
    Object.defineProperty(window, "Notification", {
      configurable: true,
      value: { permission: "granted" },
    });
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistration: vi.fn(() => Promise.resolve(registration)),
      },
    });
  });

  it("unsubscribes a device left behind by another account", async () => {
    vi.mocked(getPushSubscriptionStatus).mockResolvedValue({
      data: { subscribedThisDevice: false },
    });

    await expect(removeStaleAccountSubscription(subscription)).resolves.toBe(
      false,
    );
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("allows logout when either server deletion or browser unsubscribe is safe", async () => {
    vi.mocked(unregisterPushSubscription).mockRejectedValue(
      new Error("api offline"),
    );
    unsubscribe.mockResolvedValueOnce(true);

    await expect(detachPushBeforeLogout()).resolves.toBe(true);
    expect(close).toHaveBeenCalledOnce();
  });

  it("blocks account switching when neither cleanup path succeeds", async () => {
    vi.mocked(unregisterPushSubscription).mockRejectedValue(
      new Error("api offline"),
    );
    unsubscribe.mockRejectedValueOnce(new Error("push service offline"));

    await expect(detachPushBeforeLogout()).resolves.toBe(false);
  });
});
