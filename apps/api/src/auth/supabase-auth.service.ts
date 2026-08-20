import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { ApiEnvironment } from "../config/env";
import type { AuthenticatedUser } from "./auth.types";

@Injectable()
export class SupabaseAuthService {
  private readonly client?: SupabaseClient;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<ApiEnvironment, true>,
  ) {
    const url = config.get("SUPABASE_URL", { infer: true });
    const anonKey = config.get("SUPABASE_ANON_KEY", { infer: true });
    if (url && anonKey) {
      this.client = createClient(url, anonKey, {
        auth: {
          autoRefreshToken: false,
          detectSessionInUrl: false,
          persistSession: false,
        },
      });
    }
  }

  async authenticate(accessToken: string): Promise<AuthenticatedUser> {
    if (!this.client) {
      throw new ServiceUnavailableException({
        code: "AUTH_UNAVAILABLE",
        message: "L’authentification n’est pas configurée.",
      });
    }

    const { data, error } = await this.client.auth.getClaims(accessToken);
    const subject = data?.claims?.sub;
    if (error || typeof subject !== "string") {
      throw new UnauthorizedException({
        code: "INVALID_SESSION",
        message: "Votre session a expiré. Reconnectez-vous.",
      });
    }

    return {
      id: subject,
      email: typeof data?.claims?.email === "string" ? data.claims.email : null,
    };
  }
}
