import type { OnboardingStatusRecord } from "@dokja/database";

export interface OnboardingPersistence {
  getStatus(userId: string): Promise<OnboardingStatusRecord>;
  complete(userId: string): Promise<OnboardingStatusRecord>;
}

export const ONBOARDING_PERSISTENCE = Symbol("ONBOARDING_PERSISTENCE");
