import { createDatabase, NotificationRepository } from "@dokja/database";
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { ApiEnvironment } from "../config/env";
import type { NotificationsPersistence } from "./notifications.contracts";

@Injectable()
export class DatabaseNotificationsPersistence
  implements NotificationsPersistence, OnModuleDestroy
{
  private readonly connection?: ReturnType<typeof createDatabase>;
  private readonly repository?: NotificationRepository;

  constructor(
    @Inject(ConfigService) config: ConfigService<ApiEnvironment, true>,
  ) {
    const databaseUrl = config.get("DATABASE_URL", { infer: true });
    if (databaseUrl) {
      this.connection = createDatabase(databaseUrl);
      this.repository = new NotificationRepository(this.connection.db);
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
            "Les notifications sont indisponibles ou leurs migrations ne sont pas appliquées.",
        },
        { cause: error },
      );
    }
  }

  listForUser(...args: Parameters<NotificationRepository["listForUser"]>) {
    return this.execute(() => this.ready.listForUser(...args));
  }

  countUnread(...args: Parameters<NotificationRepository["countUnread"]>) {
    return this.execute(() => this.ready.countUnread(...args));
  }

  markRead(...args: Parameters<NotificationRepository["markRead"]>) {
    return this.execute(() => this.ready.markRead(...args));
  }

  markAllRead(...args: Parameters<NotificationRepository["markAllRead"]>) {
    return this.execute(() => this.ready.markAllRead(...args));
  }

  async onModuleDestroy() {
    await this.connection?.close();
  }
}
