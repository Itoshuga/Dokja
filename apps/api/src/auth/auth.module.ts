import { Global, Module } from "@nestjs/common";

import { AuthenticatedGuard, OptionalAuthenticatedGuard } from "./auth.guards";
import { SupabaseAuthService } from "./supabase-auth.service";

@Global()
@Module({
  providers: [
    SupabaseAuthService,
    AuthenticatedGuard,
    OptionalAuthenticatedGuard,
  ],
  exports: [
    SupabaseAuthService,
    AuthenticatedGuard,
    OptionalAuthenticatedGuard,
  ],
})
export class AuthModule {}
