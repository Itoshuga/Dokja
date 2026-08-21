import { createDatabase, PushRepository } from "@dokja/database";
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { ApiEnvironment } from "../config/env";
import type { PushPersistence } from "./push.contracts";

@Injectable()
export class DatabasePushPersistence
  implements PushPersistence, OnModuleDestroy
{
  private readonly connection?: ReturnType<typeof createDatabase>;
  private readonly repository?: PushRepository;

  constructor(
    @Inject(ConfigService) config: ConfigService<ApiEnvironment, true>,
  ) {
    const databaseUrl = config.get("DATABASE_URL", { infer: true });
    if (databaseUrl) {
      this.connection = createDatabase(databaseUrl);
      this.repository = new PushRepository(this.connection.db);
    }
  }

  private get ready() {
    if (!this.repository) {
      throw new ServiceUnavailableException({
        code: "DATABASE_UNAVAILABLE",
        message: "La base de données n’est pas configurée.",
      });
    }
    return this.repository;
  }

  private async execute<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException(
        {
          code: "DATABASE_UNAVAILABLE",
          message:
            "Les abonnements Push sont indisponibles ou leur migration n’est pas appliquée.",
        },
        { cause: error },
      );
    }
  }

  saveSubscription(...args: Parameters<PushRepository["saveSubscription"]>) {
    return this.execute(() => this.ready.saveSubscription(...args));
  }

  isSubscriptionOwnedByUser(
    ...args: Parameters<PushRepository["isSubscriptionOwnedByUser"]>
  ) {
    return this.execute(() =>
      this.ready.isSubscriptionOwnedByUser(...args),
    );
  }

  deleteSubscriptionForUser(
    ...args: Parameters<PushRepository["deleteSubscriptionForUser"]>
  ) {
    return this.execute(() => this.ready.deleteSubscriptionForUser(...args));
  }

  async onModuleDestroy() {
    await this.connection?.close();
  }
}
