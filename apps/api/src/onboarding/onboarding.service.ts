import { Inject, Injectable } from "@nestjs/common";

import {
  ONBOARDING_PERSISTENCE,
  type OnboardingPersistence,
} from "./onboarding.contracts";

@Injectable()
export class OnboardingService {
  constructor(
    @Inject(ONBOARDING_PERSISTENCE)
    private readonly persistence: OnboardingPersistence,
  ) {}

  async getStatus(userId: string) {
    return { data: await this.persistence.getStatus(userId) };
  }

  async complete(userId: string) {
    return { data: await this.persistence.complete(userId) };
  }
}
