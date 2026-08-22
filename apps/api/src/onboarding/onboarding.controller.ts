import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  UseGuards,
} from "@nestjs/common";

import { AuthenticatedGuard } from "../auth/auth.guards";
import { CurrentUser } from "../auth/current-user.decorator";
import type { AuthenticatedUser } from "../auth/auth.types";
import { OnboardingService } from "./onboarding.service";

@Controller("me/onboarding")
@UseGuards(AuthenticatedGuard)
export class OnboardingController {
  constructor(
    @Inject(OnboardingService) private readonly onboarding: OnboardingService,
  ) {}

  @Get()
  getStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.onboarding.getStatus(user.id);
  }

  @Post("complete")
  @HttpCode(200)
  complete(@CurrentUser() user: AuthenticatedUser) {
    return this.onboarding.complete(user.id);
  }
}
