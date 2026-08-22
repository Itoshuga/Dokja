import type { HomeDashboardRecord } from "@dokja/database";

export interface HomePersistence {
  getDashboard(userId: string): Promise<HomeDashboardRecord>;
}

export const HOME_PERSISTENCE = Symbol("HOME_PERSISTENCE");
