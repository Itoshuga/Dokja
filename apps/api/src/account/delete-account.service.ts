import { ForbiddenException, Inject, Injectable } from "@nestjs/common";

import type { AuthenticatedUser } from "../auth/auth.types";
import {
  ACCOUNT_DELETION_GATEWAY,
  type AccountDeletionGateway,
} from "./account.contracts";

export const ACCOUNT_DELETION_REAUTH_MAX_AGE_MS = 10 * 60 * 1_000;

@Injectable()
export class DeleteAccountService {
  constructor(
    @Inject(ACCOUNT_DELETION_GATEWAY)
    private readonly gateway: AccountDeletionGateway,
  ) {}

  async execute(user: AuthenticatedUser): Promise<void> {
    const authenticatedAt = user.recentPasswordAuthenticationAt?.getTime();
    const age =
      authenticatedAt === undefined
        ? Number.POSITIVE_INFINITY
        : Date.now() - authenticatedAt;

    if (age < 0 || age > ACCOUNT_DELETION_REAUTH_MAX_AGE_MS) {
      throw new ForbiddenException({
        code: "REAUTHENTICATION_REQUIRED",
        message:
          "Confirmez à nouveau votre mot de passe avant de supprimer le compte.",
      });
    }

    await this.gateway.hardDeleteAuthUser(user.id);
  }
}
