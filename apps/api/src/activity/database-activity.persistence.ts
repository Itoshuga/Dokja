import {
  ActivityRepository,
  createDatabase,
  InvalidActivityCursorError,
} from "@dokja/database";
import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { ApiEnvironment } from "../config/env";
import type { ActivityPersistence } from "./activity.contracts";

@Injectable()
export class DatabaseActivityPersistence
  implements ActivityPersistence, OnModuleDestroy
{
  private readonly connection?: ReturnType<typeof createDatabase>;
  private readonly repository?: ActivityRepository;

  constructor(
    @Inject(ConfigService) config: ConfigService<ApiEnvironment, true>,
  ) {
    const databaseUrl = config.get("DATABASE_URL", { infer: true });
    if (databaseUrl) {
      this.connection = createDatabase(databaseUrl);
      this.repository = new ActivityRepository(this.connection.db);
    }
  }

  async list(options: Parameters<ActivityRepository["list"]>[0]) {
    if (!this.repository) {
      throw new ServiceUnavailableException({
        code: "DATABASE_UNAVAILABLE",
        message: "La base de données n’est pas configurée.",
      });
    }
    try {
      return await this.repository.list(options);
    } catch (error) {
      if (error instanceof InvalidActivityCursorError) {
        throw new BadRequestException({
          code: "INVALID_ACTIVITY_CURSOR",
          message: error.message,
        });
      }
      throw new ServiceUnavailableException(
        {
          code: "DATABASE_UNAVAILABLE",
          message:
            "L’activité récente est indisponible ou ses migrations ne sont pas appliquées.",
        },
        { cause: error },
      );
    }
  }

  async onModuleDestroy() {
    await this.connection?.close();
  }
}
