import type {
  PushSubscriptionInput,
  SavePushSubscriptionResult,
} from "@dokja/database";

export interface PushPersistence {
  saveSubscription(
    userId: string,
    subscription: PushSubscriptionInput,
    now: Date,
  ): Promise<SavePushSubscriptionResult>;
  isSubscriptionOwnedByUser(
    userId: string,
    endpoint: string,
  ): Promise<boolean>;
  deleteSubscriptionForUser(
    userId: string,
    endpoint: string,
  ): Promise<boolean>;
}

export const PUSH_PERSISTENCE = Symbol("PUSH_PERSISTENCE");
