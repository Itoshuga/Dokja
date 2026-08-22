import type {
  PushSubscriptionInput,
  SavePushSubscriptionResult,
} from "@dokja/database";
import { ConfigService } from "@nestjs/config";

import type { ApiEnvironment } from "../config/env";
import type { PushPersistence } from "./push.contracts";
import { PushService } from "./push.service";

const USER_A = "00000000-0000-4000-8000-0000000000a1";
const USER_B = "00000000-0000-4000-8000-0000000000b2";
const ENDPOINT = "https://push.example.test/subscription-a";

class MemoryPushPersistence implements PushPersistence {
  private readonly subscriptions = new Map<
    string,
    { id: string; userId: string; subscription: PushSubscriptionInput }
  >();

  saveSubscription(
    userId: string,
    subscription: PushSubscriptionInput,
  ): Promise<SavePushSubscriptionResult> {
    const existing = this.subscriptions.get(subscription.endpoint);
    if (existing && existing.userId !== userId) {
      return Promise.resolve({ status: "OWNERSHIP_CONFLICT" });
    }
    const id = existing?.id ?? "00000000-0000-4000-8000-000000000001";
    this.subscriptions.set(subscription.endpoint, {
      id,
      userId,
      subscription,
    });
    return Promise.resolve({
      id,
      status: existing ? "UPDATED" : "CREATED",
    });
  }

  isSubscriptionOwnedByUser(userId: string, endpoint: string) {
    return Promise.resolve(this.subscriptions.get(endpoint)?.userId === userId);
  }

  deleteSubscriptionForUser(userId: string, endpoint: string) {
    if (this.subscriptions.get(endpoint)?.userId !== userId) {
      return Promise.resolve(false);
    }
    this.subscriptions.delete(endpoint);
    return Promise.resolve(true);
  }
}

const subscription = {
  endpoint: ENDPOINT,
  expirationTime: null,
  keys: {
    auth: "abcdefghijklmnopqrstuv",
    p256dh: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
  },
};

describe("PushService", () => {
  let service: PushService;

  beforeEach(() => {
    service = new PushService(
      new MemoryPushPersistence(),
      new ConfigService<ApiEnvironment, true>({
        WEB_PUSH_VAPID_PUBLIC_KEY: "public-vapid-key",
      }),
    );
  });

  it("creates and updates the same browser subscription idempotently", async () => {
    await expect(
      service.subscribe(USER_A, subscription),
    ).resolves.toMatchObject({
      data: { created: true, subscribed: true },
    });
    await expect(
      service.subscribe(USER_A, subscription),
    ).resolves.toMatchObject({
      data: { created: false, subscribed: true },
    });
    await expect(service.status(USER_A, ENDPOINT)).resolves.toEqual({
      data: { subscribedThisDevice: true },
    });
  });

  it("never transfers an endpoint to another authenticated user", async () => {
    await service.subscribe(USER_A, subscription);
    await expect(service.subscribe(USER_B, subscription)).rejects.toMatchObject(
      {
        status: 409,
      },
    );
    await expect(service.unsubscribe(USER_B, ENDPOINT)).resolves.toEqual({
      data: { removed: false, subscribed: false },
    });
    await expect(service.status(USER_A, ENDPOINT)).resolves.toEqual({
      data: { subscribedThisDevice: true },
    });
  });

  it("removes only the current user's device and stays idempotent", async () => {
    await service.subscribe(USER_A, subscription);
    await expect(service.unsubscribe(USER_A, ENDPOINT)).resolves.toEqual({
      data: { removed: true, subscribed: false },
    });
    await expect(service.unsubscribe(USER_A, ENDPOINT)).resolves.toEqual({
      data: { removed: false, subscribed: false },
    });
  });

  it("does not accept subscriptions while VAPID is unavailable", async () => {
    const unavailable = new PushService(
      new MemoryPushPersistence(),
      new ConfigService<ApiEnvironment, true>({}),
    );

    expect(unavailable.configForClient()).toEqual({
      data: { available: false, publicKey: null },
    });
    await expect(
      unavailable.subscribe(USER_A, subscription),
    ).rejects.toMatchObject({ status: 503 });
  });
});
