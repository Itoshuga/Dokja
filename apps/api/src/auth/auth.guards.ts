import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";

import type { RequestWithUser } from "./auth.types";
import { SupabaseAuthService } from "./supabase-auth.service";

function bearerToken(request: RequestWithUser) {
  const authorization = request.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) return null;
  const token = authorization.slice("Bearer ".length).trim();
  return token.length > 0 ? token : null;
}

@Injectable()
export class AuthenticatedGuard implements CanActivate {
  constructor(
    @Inject(SupabaseAuthService)
    private readonly auth: SupabaseAuthService,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = bearerToken(request);
    if (!token) {
      throw new UnauthorizedException({
        code: "AUTH_REQUIRED",
        message: "Connectez-vous pour continuer.",
      });
    }
    request.user = await this.auth.authenticate(token);
    return true;
  }
}

@Injectable()
export class OptionalAuthenticatedGuard implements CanActivate {
  constructor(
    @Inject(SupabaseAuthService)
    private readonly auth: SupabaseAuthService,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = bearerToken(request);
    if (token) request.user = await this.auth.authenticate(token);
    return true;
  }
}
