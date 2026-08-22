import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Inject,
  UseGuards,
} from "@nestjs/common";

import { AuthenticatedGuard } from "../auth/auth.guards";
import { CurrentUser } from "../auth/current-user.decorator";
import type { AuthenticatedUser } from "../auth/auth.types";
import { DeleteAccountService } from "./delete-account.service";

@Controller("me")
@UseGuards(AuthenticatedGuard)
export class AccountController {
  constructor(
    @Inject(DeleteAccountService)
    private readonly deleteAccount: DeleteAccountService,
  ) {}

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    await this.deleteAccount.execute(user);
  }
}
