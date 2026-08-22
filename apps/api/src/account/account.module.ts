import { Module } from "@nestjs/common";

import { ACCOUNT_DELETION_GATEWAY } from "./account.contracts";
import { AccountController } from "./account.controller";
import { DeleteAccountService } from "./delete-account.service";
import { SupabaseAccountDeletionGateway } from "./supabase-account-deletion.gateway";

@Module({
  controllers: [AccountController],
  providers: [
    DeleteAccountService,
    SupabaseAccountDeletionGateway,
    {
      provide: ACCOUNT_DELETION_GATEWAY,
      useExisting: SupabaseAccountDeletionGateway,
    },
  ],
})
export class AccountModule {}
