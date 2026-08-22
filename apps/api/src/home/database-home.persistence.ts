import { createDatabase, HomeRepository } from "@dokja/database";
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { ApiEnvironment } from "../config/env";
import type { HomePersistence } from "./home.contracts";

@Injectable()
export class DatabaseHomePersistence
  implements HomePersistence, OnModuleDestroy
{
  private readonly connection?: ReturnType<typeof createDatabase>;
  private readonly repository?: HomeRepository;

  constructor(
    @Inject(ConfigService) config: ConfigService<ApiEnvironment, true>,
  ) {
    const databaseUrl = config.get("DATABASE_URL", { infer: true });
    if (databaseUrl) {
      this.connection = createDatabase(databaseUrl);
      this.repository = new HomeRepository(this.connection.db);
    }
  }

  async getDashboard(userId: string) {
    if (!this.repository) {
      throw new ServiceUnavailableException({
        code: "DATABASE_UNAVAILABLE",
        message: "La base de données n’est pas configurée.",
      });
    }
    try {
      return await this.repository.getDashboard(userId);
    } catch (error) {
      throw new ServiceUnavailableException(
        {
          code: "DATABASE_UNAVAILABLE",
          message:
            "La Home est indisponible ou ses migrations ne sont pas appliquées.",
        },
        { cause: error },
      );
    }
  }

  async onModuleDestroy() {
    await this.connection?.close();
  }
}
