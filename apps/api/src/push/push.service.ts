import {
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { ApiEnvironment } from "../config/env";
import { PUSH_PERSISTENCE, type PushPersistence } from "./push.contracts";
import type { PushSubscriptionBody } from "./push.schemas";

@Injectable()
export class PushService {
  constructor(
    @Inject(PUSH_PERSISTENCE)
    private readonly persistence: PushPersistence,
    @Inject(ConfigService)
    private readonly config: ConfigService<ApiEnvironment, true>,
  ) {}

  configForClient() {
    const publicKey = this.config.get("WEB_PUSH_VAPID_PUBLIC_KEY", {
      infer: true,
    });
    return {
      data: { available: Boolean(publicKey), publicKey: publicKey ?? null },
    };
  }

  async subscribe(userId: string, body: PushSubscriptionBody) {
    if (!this.config.get("WEB_PUSH_VAPID_PUBLIC_KEY", { infer: true })) {
      throw new ServiceUnavailableException({
        code: "WEB_PUSH_NOT_CONFIGURED",
        message: "Les notifications Push ne sont pas encore configurées.",
      });
    }
    const result = await this.persistence.saveSubscription(
      userId,
      { endpoint: body.endpoint, keys: body.keys },
      new Date(),
    );
    if (result.status === "OWNERSHIP_CONFLICT") {
      throw new ConflictException({
        code: "PUSH_SUBSCRIPTION_OWNED_BY_ANOTHER_ACCOUNT",
        message:
          "Cet appareil est encore associé à un autre compte. Désactivez ses notifications avant de réessayer.",
      });
    }
    return {
      data: {
        id: result.id,
        subscribed: true,
        created: result.status === "CREATED",
      },
    };
  }

  async status(userId: string, endpoint: string) {
    return {
      data: {
        subscribedThisDevice: await this.persistence.isSubscriptionOwnedByUser(
          userId,
          endpoint,
        ),
      },
    };
  }

  async unsubscribe(userId: string, endpoint: string) {
    return {
      data: {
        subscribed: false,
        removed: await this.persistence.deleteSubscriptionForUser(
          userId,
          endpoint,
        ),
      },
    };
  }
}
