import { Controller, Get, Inject, UseGuards } from "@nestjs/common";

import { AuthenticatedGuard } from "../auth/auth.guards";
import { CurrentUser } from "../auth/current-user.decorator";
import type { AuthenticatedUser } from "../auth/auth.types";
import { HomeService } from "./home.service";

@Controller("home")
@UseGuards(AuthenticatedGuard)
export class HomeController {
  constructor(@Inject(HomeService) private readonly home: HomeService) {}

  @Get()
  getHome(@CurrentUser() user: AuthenticatedUser) {
    return this.home.getHome(user.id);
  }
}
