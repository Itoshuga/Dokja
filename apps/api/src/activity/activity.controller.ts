import { Controller, Get, Inject, Query, UseGuards } from "@nestjs/common";

import { AuthenticatedGuard } from "../auth/auth.guards";
import { CurrentUser } from "../auth/current-user.decorator";
import type { AuthenticatedUser } from "../auth/auth.types";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { activityQuerySchema, type ActivityQuery } from "./activity.schemas";
import { ActivityService } from "./activity.service";

@Controller("activity")
@UseGuards(AuthenticatedGuard)
export class ActivityController {
  constructor(
    @Inject(ActivityService) private readonly activity: ActivityService,
  ) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(activityQuerySchema)) query: ActivityQuery,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.activity.list(user.id, query);
  }
}
