import { eq, sql } from "drizzle-orm";

import type { Database } from "../client.js";
import { userProfiles } from "../schema/index.js";

export type OnboardingStatusRecord = Readonly<{
  completed: boolean;
  completedAt: Date | null;
}>;

export class UserProfileRepository {
  constructor(private readonly db: Database) {}

  async getOnboardingStatus(userId: string): Promise<OnboardingStatusRecord> {
    const [profile] = await this.db
      .select({ completedAt: userProfiles.onboardingCompletedAt })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);

    return {
      completed: profile?.completedAt != null,
      completedAt: profile?.completedAt ?? null,
    };
  }

  async completeOnboarding(userId: string): Promise<OnboardingStatusRecord> {
    const now = new Date();
    const [profile] = await this.db
      .insert(userProfiles)
      .values({ userId, onboardingCompletedAt: now })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: {
          onboardingCompletedAt: sql`coalesce(${userProfiles.onboardingCompletedAt}, ${now})`,
          updatedAt: now,
        },
      })
      .returning({ completedAt: userProfiles.onboardingCompletedAt });

    return { completed: true, completedAt: profile?.completedAt ?? now };
  }
}
