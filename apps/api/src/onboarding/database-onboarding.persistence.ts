import { createDatabase, UserProfileRepository } from "@dokja/database";
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { ApiEnvironment } from "../config/env";
import type { OnboardingPersistence } from "./onboarding.contracts";

@Injectable()
export class DatabaseOnboardingPersistence
  implements OnboardingPersistence, OnModuleDestroy
{
  private readonly connection?: ReturnType<typeof createDatabase>;
  private readonly repository?: UserProfileRepository;

  constructor(
    @Inject(ConfigService) config: ConfigService<ApiEnvironment, true>,
  ) {
    const databaseUrl = config.get("DATABASE_URL", { infer: true });
    if (databaseUrl) {
      this.connection = createDatabase(databaseUrl);
      this.repository = new UserProfileRepository(this.connection.db);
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

  getStatus(userId: string) {
    return this.ready.getOnboardingStatus(userId);
  }

  complete(userId: string) {
    return this.ready.completeOnboarding(userId);
  }

  async onModuleDestroy() {
    await this.connection?.close();
  }
}
