import webpush from "web-push";

import type { WebPushVapidConfig } from "../config/env.js";

export type WebPushSubscription = Readonly<{
  endpoint: string;
  keys: Readonly<{ auth: string; p256dh: string }>;
}>;

export interface WebPushSender {
  send(subscription: WebPushSubscription, payload: string): Promise<void>;
}

export class WebPushGateway implements WebPushSender {
  constructor(private readonly vapid: WebPushVapidConfig) {}

  async send(subscription: WebPushSubscription, payload: string) {
    await webpush.sendNotification(subscription, payload, {
      TTL: 3_600,
      urgency: "normal",
      timeout: 10_000,
      vapidDetails: this.vapid,
    });
  }
}

export type PushFailure = Readonly<{
  code: string;
  kind: "EXPIRED" | "PERMANENT" | "TRANSIENT";
}>;

export function classifyPushFailure(error: unknown): PushFailure {
  if (error instanceof webpush.WebPushError) {
    const status = error.statusCode;
    if (status === 400 || status === 404 || status === 410) {
      return { code: `HTTP_${status}`, kind: "EXPIRED" };
    }
    if (status === 408 || status === 425 || status === 429 || status >= 500) {
      return { code: `HTTP_${status}`, kind: "TRANSIENT" };
    }
    return { code: `HTTP_${status}`, kind: "PERMANENT" };
  }
  return { code: "NETWORK_ERROR", kind: "TRANSIENT" };
}
