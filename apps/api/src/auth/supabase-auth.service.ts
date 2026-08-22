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

type AuthenticationMethodReference = Readonly<{
  method: string;
  timestamp: number;
}>;

function isAuthenticationMethodReference(
  value: unknown,
): value is AuthenticationMethodReference {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.method === "string" &&
    typeof candidate.timestamp === "number" &&
    Number.isFinite(candidate.timestamp)
  );
}

export function latestPasswordAuthenticationAt(claims: unknown): Date | null {
  if (!claims || typeof claims !== "object") return null;
  const amr = (claims as Record<string, unknown>).amr;
  if (!Array.isArray(amr)) return null;

  const latestTimestamp = amr
    .filter(isAuthenticationMethodReference)
    .filter(({ method }) => method === "password")
    .reduce<number | null>(
      (latest, { timestamp }) =>
        latest === null || timestamp > latest ? timestamp : latest,
      null,
    );

  return latestTimestamp === null ? null : new Date(latestTimestamp * 1_000);
}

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

    const { data: claimsData, error: claimsError } =
      await this.client.auth.getClaims(accessToken);
    const subject = claimsData?.claims?.sub;
    if (claimsError || typeof subject !== "string") {
      throw new UnauthorizedException({
        code: "INVALID_SESSION",
        message: "Votre session a expiré. Reconnectez-vous.",
      });
    }

    // getClaims verifies the JWT signature. getUser additionally asks Supabase
    // Auth whether the user still exists, closing the otherwise-valid JWT window
    // after a hard account deletion.
    const { data: userData, error: userError } =
      await this.client.auth.getUser(accessToken);
    if (userError || userData.user?.id !== subject) {
      throw new UnauthorizedException({
        code: "INVALID_SESSION",
        message: "Votre session a expiré. Reconnectez-vous.",
      });
    }

    return {
      id: subject,
      email: userData.user.email ?? null,
      recentPasswordAuthenticationAt: latestPasswordAuthenticationAt(
        claimsData?.claims,
      ),
    };
  }
}
