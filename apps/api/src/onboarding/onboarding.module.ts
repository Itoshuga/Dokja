import { Module } from "@nestjs/common";

import { DatabaseOnboardingPersistence } from "./database-onboarding.persistence";
import { ONBOARDING_PERSISTENCE } from "./onboarding.contracts";
import { OnboardingController } from "./onboarding.controller";
import { OnboardingService } from "./onboarding.service";

@Module({
  controllers: [OnboardingController],
  providers: [
    OnboardingService,
    DatabaseOnboardingPersistence,
    {
      provide: ONBOARDING_PERSISTENCE,
      useExisting: DatabaseOnboardingPersistence,
    },
  ],
})
export class OnboardingModule {}
