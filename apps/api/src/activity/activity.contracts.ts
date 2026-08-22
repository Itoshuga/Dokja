import type { ActivityListOptions, ActivityPageRecord } from "@dokja/database";

export interface ActivityPersistence {
  list(options: ActivityListOptions): Promise<ActivityPageRecord>;
}

export const ACTIVITY_PERSISTENCE = Symbol("ACTIVITY_PERSISTENCE");
