import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Post,
  UseGuards,
} from "@nestjs/common";

import { AuthenticatedGuard } from "../auth/auth.guards";
import { CurrentUser } from "../auth/current-user.decorator";
import type { AuthenticatedUser } from "../auth/auth.types";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import {
  pushEndpointBodySchema,
  pushSubscriptionSchema,
  type PushEndpointBody,
  type PushSubscriptionBody,
} from "./push.schemas";
import { PushService } from "./push.service";

@Controller("push")
@UseGuards(AuthenticatedGuard)
export class PushController {
  constructor(
    @Inject(PushService)
    private readonly push: PushService,
  ) {}

  @Get("config")
  config() {
    return this.push.configForClient();
  }

  @Post("subscriptions")
  subscribe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(pushSubscriptionSchema))
    body: PushSubscriptionBody,
  ) {
    return this.push.subscribe(user.id, body);
  }

  @Post("subscriptions/status")
  status(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(pushEndpointBodySchema)) body: PushEndpointBody,
  ) {
    return this.push.status(user.id, body.endpoint);
  }

  @Delete("subscriptions")
  unsubscribe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(pushEndpointBodySchema)) body: PushEndpointBody,
  ) {
    return this.push.unsubscribe(user.id, body.endpoint);
  }
}
