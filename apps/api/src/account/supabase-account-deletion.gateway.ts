import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { ApiEnvironment } from "../config/env";
import type { AccountDeletionGateway } from "./account.contracts";

function isAlreadyDeleted(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const candidate = error as Record<string, unknown>;
  return candidate.status === 404 || candidate.code === "user_not_found";
}

@Injectable()
export class SupabaseAccountDeletionGateway implements AccountDeletionGateway {
  private readonly client?: SupabaseClient;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<ApiEnvironment, true>,
  ) {
    const url = config.get("SUPABASE_URL", { infer: true });
    const serviceRoleKey = config.get("SUPABASE_SERVICE_ROLE_KEY", {
      infer: true,
    });
    if (url && serviceRoleKey) {
      this.client = createClient(url, serviceRoleKey, {
        auth: {
          autoRefreshToken: false,
          detectSessionInUrl: false,
          persistSession: false,
        },
      });
    }
  }

  async hardDeleteAuthUser(userId: string): Promise<void> {
    if (!this.client) {
      throw new ServiceUnavailableException({
        code: "ACCOUNT_DELETION_UNAVAILABLE",
        message: "La suppression de compte n’est pas configurée.",
      });
    }

    const { error } = await this.client.auth.admin.deleteUser(userId, false);
    if (!error || isAlreadyDeleted(error)) return;

    throw new ServiceUnavailableException({
      code: "ACCOUNT_DELETION_FAILED",
      message:
        "Le compte n’a pas pu être supprimé. Aucune réussite n’a été confirmée ; réessayez.",
    });
  }
}
