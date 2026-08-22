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
  retryAfterMs?: number;
}>;

const MAX_RETRY_AFTER_MS = 24 * 60 * 60 * 1_000;

function parseRetryAfter(value: string | string[] | undefined) {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (!candidate) return undefined;
  const seconds = Number(candidate);
  const delay = Number.isFinite(seconds)
    ? seconds * 1_000
    : Date.parse(candidate) - Date.now();
  if (!Number.isFinite(delay) || delay < 0) return undefined;
  return Math.min(Math.ceil(delay), MAX_RETRY_AFTER_MS);
}

export function classifyPushFailure(error: unknown): PushFailure {
  if (error instanceof webpush.WebPushError) {
    const status = error.statusCode;
    if (status === 404 || status === 410) {
      return { code: `HTTP_${status}`, kind: "EXPIRED" };
    }
    if (status === 408 || status === 425 || status === 429 || status >= 500) {
      const retryAfterMs = parseRetryAfter(error.headers["retry-after"]);
      return {
        code: `HTTP_${status}`,
        kind: "TRANSIENT",
        ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
      };
    }
    return { code: `HTTP_${status}`, kind: "PERMANENT" };
  }
  return { code: "NETWORK_ERROR", kind: "TRANSIENT" };
}
