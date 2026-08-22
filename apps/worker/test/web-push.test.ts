import assert from "node:assert/strict";
import test from "node:test";
import webpush from "web-push";

import type { PushDeliveryNotification } from "@dokja/database";

import { workerEnv } from "../src/config/env.js";
import { createPushDispatcherProcessor } from "../src/push/dispatcher.js";
import { createWebPushProcessor } from "../src/push/processor.js";
import { WebPushRetryError } from "../src/push/queue.js";
import type { WebPushSender } from "../src/push/web-push-gateway.js";

const notificationId = "00000000-0000-4000-8000-000000000099";

function notification(readAt: Date | null = null): PushDeliveryNotification {
  return {
    id: notificationId,
    readAt,
    seriesId: "00000000-0000-4000-8000-000000000001",
    seriesSlug: "solo-leveling",
    seriesTitle: "Solo Leveling",
    chapters: [
      {
        id: "00000000-0000-4000-8000-000000000201",
        numberLabel: "201",
      },
      {
        id: "00000000-0000-4000-8000-000000000202",
        numberLabel: "202",
      },
      {
        id: "00000000-0000-4000-8000-000000000203",
        numberLabel: "203",
      },
    ],
    deliveries: ["desktop", "phone"].map((device, index) => ({
      id: `00000000-0000-4000-8000-00000000001${index}`,
      subscription: {
        id: `00000000-0000-4000-8000-00000000002${index}`,
        endpoint: `https://push.example.test/${device}`,
        auth: "abcdefghijklmnopqrstuv",
        p256dh:
          "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
      },
    })),
  };
}

class MemoryDeliveryRepository {
  readonly accepted: string[] = [];
  readonly expired: string[] = [];
  readonly permanent: string[] = [];
  readonly transient: string[] = [];
  skipped = 0;

  constructor(private readonly source: PushDeliveryNotification | null) {}

  loadPendingDelivery() {
    if (!this.source) return Promise.resolve(null);
    const deliveries = this.source.deliveries.filter(
      ({ id, subscription }) =>
        !this.accepted.includes(id) &&
        !this.permanent.includes(id) &&
        !this.expired.includes(subscription.id),
    );
    return Promise.resolve({ ...this.source, deliveries });
  }

  markAccepted(deliveryId: string) {
    this.accepted.push(deliveryId);
    return Promise.resolve();
  }

  deleteExpiredSubscription(subscriptionId: string) {
    this.expired.push(subscriptionId);
    return Promise.resolve();
  }

  markPermanentFailure(deliveryId: string) {
    this.permanent.push(deliveryId);
    return Promise.resolve();
  }

  markTransientFailure(deliveryId: string) {
    this.transient.push(deliveryId);
    return Promise.resolve();
  }

  markPendingSkipped() {
    this.skipped = this.source?.deliveries.length ?? 0;
    return Promise.resolve(this.skipped);
  }
}

function processor(
  repository: MemoryDeliveryRepository,
  sender: WebPushSender,
) {
  return createWebPushProcessor({
    repository,
    sender,
    environment: workerEnv,
    clock: { now: () => new Date("2026-08-21T12:00:00.000Z") },
    logger: { info: () => undefined, error: () => undefined },
  });
}

const job = {
  data: { notificationId },
  id: `deliver-web-push-${notificationId}`,
  name: "deliver-web-push",
};

test("one grouped notification is accepted independently on two devices", async () => {
  const repository = new MemoryDeliveryRepository(notification());
  const payloads: string[] = [];
  const result = await processor(repository, {
    send: (_subscription, payload) => {
      payloads.push(payload);
      return Promise.resolve();
    },
  })(job);

  assert.deepEqual(result, { accepted: 2, expired: 0, failed: 0, skipped: 0 });
  assert.equal(payloads.length, 2);
  assert.equal(payloads[0], payloads[1]);
  assert.match(payloads[0] ?? "", /201, 202, 203/);
  assert.equal(repository.accepted.length, 2);
});

test("an expired device is deleted without cancelling a successful device", async () => {
  const repository = new MemoryDeliveryRepository(notification());
  const result = await processor(repository, {
    send: (subscription) => {
      if (subscription.endpoint.endsWith("phone")) {
        return Promise.reject(
          new webpush.WebPushError("gone", 410, {}, "", subscription.endpoint),
        );
      }
      return Promise.resolve();
    },
  })(job);

  assert.deepEqual(result, { accepted: 1, expired: 1, failed: 0, skipped: 0 });
  assert.equal(repository.accepted.length, 1);
  assert.equal(repository.expired.length, 1);
});

test("a transient partial failure retries only the still-pending device", async () => {
  const repository = new MemoryDeliveryRepository(notification());
  let phoneAttempts = 0;
  let desktopAttempts = 0;
  const run = processor(repository, {
    send: (subscription) => {
      if (subscription.endpoint.endsWith("desktop")) {
        desktopAttempts += 1;
        return Promise.resolve();
      }
      phoneAttempts += 1;
      if (phoneAttempts === 1) {
        return Promise.reject(
          new webpush.WebPushError(
            "unavailable",
            503,
            {},
            "",
            subscription.endpoint,
          ),
        );
      }
      return Promise.resolve();
    },
  });

  await assert.rejects(run(job), /à réessayer/);
  await assert.doesNotReject(run(job));
  assert.equal(desktopAttempts, 1);
  assert.equal(phoneAttempts, 2);
  assert.equal(repository.accepted.length, 2);
});

test("Retry-After is preserved for BullMQ without retrying accepted devices", async () => {
  const repository = new MemoryDeliveryRepository(notification());
  const run = processor(repository, {
    send: (subscription) =>
      subscription.endpoint.endsWith("phone")
        ? Promise.reject(
            new webpush.WebPushError(
              "rate limited",
              429,
              { "retry-after": "60" },
              "",
              subscription.endpoint,
            ),
          )
        : Promise.resolve(),
  });

  await assert.rejects(run(job), (error: unknown) => {
    assert.ok(error instanceof WebPushRetryError);
    assert.equal(error.retryAfterMs, 60_000);
    return true;
  });
  assert.equal(repository.accepted.length, 1);
});

test("a malformed request is permanent but does not delete the subscription", async () => {
  const repository = new MemoryDeliveryRepository(notification());
  const result = await processor(repository, {
    send: (subscription) =>
      subscription.endpoint.endsWith("phone")
        ? Promise.reject(
            new webpush.WebPushError(
              "bad request",
              400,
              {},
              "",
              subscription.endpoint,
            ),
          )
        : Promise.resolve(),
  })(job);

  assert.deepEqual(result, { accepted: 1, expired: 0, failed: 1, skipped: 0 });
  assert.equal(repository.expired.length, 0);
  assert.equal(repository.permanent.length, 1);
});

test("the final transient attempt becomes a terminal delivery failure", async () => {
  const repository = new MemoryDeliveryRepository(notification());
  const result = await processor(repository, {
    send: (subscription) =>
      subscription.endpoint.endsWith("phone")
        ? Promise.reject(
            new webpush.WebPushError(
              "unavailable",
              503,
              {},
              "",
              subscription.endpoint,
            ),
          )
        : Promise.resolve(),
  })({ ...job, attemptsMade: workerEnv.WEB_PUSH_MAX_ATTEMPTS - 1 });

  assert.deepEqual(result, { accepted: 1, expired: 0, failed: 1, skipped: 0 });
  assert.equal(repository.transient.length, 0);
  assert.equal(repository.permanent.length, 1);
});

test("a notification already read is skipped before any network send", async () => {
  const repository = new MemoryDeliveryRepository(
    notification(new Date("2026-08-21T11:59:00.000Z")),
  );
  let sends = 0;
  const result = await processor(repository, {
    send: () => {
      sends += 1;
      return Promise.resolve();
    },
  })(job);

  assert.equal(sends, 0);
  assert.equal(result.skipped, 2);
});

test("a queued job for a deleted notification is a no-op", async () => {
  const repository = new MemoryDeliveryRepository(null);
  let sends = 0;

  const result = await processor(repository, {
    send: () => {
      sends += 1;
      return Promise.resolve();
    },
  })(job);

  assert.deepEqual(result, { accepted: 0, expired: 0, failed: 0, skipped: 0 });
  assert.equal(sends, 0);
});

test("the push dispatcher enqueues bounded pending notification ids", async () => {
  const enqueued: string[] = [];
  const run = createPushDispatcherProcessor({
    repository: {
      listPendingNotificationIds: (limit) => {
        assert.equal(limit, workerEnv.WEB_PUSH_DISPATCH_BATCH_SIZE);
        return Promise.resolve([notificationId]);
      },
    },
    queue: {
      enqueue: (id) => {
        enqueued.push(id);
        return Promise.resolve(`deliver-web-push-${id}`);
      },
    },
    environment: workerEnv,
    logger: { info: () => undefined, error: () => undefined },
  });

  assert.deepEqual(await run(), { dispatched: 1 });
  assert.deepEqual(enqueued, [notificationId]);
});
