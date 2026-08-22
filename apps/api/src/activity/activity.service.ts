import { Inject, Injectable } from "@nestjs/common";

import {
  ACTIVITY_PERSISTENCE,
  type ActivityPersistence,
} from "./activity.contracts";
import type { ActivityQuery } from "./activity.schemas";

@Injectable()
export class ActivityService {
  constructor(
    @Inject(ACTIVITY_PERSISTENCE)
    private readonly persistence: ActivityPersistence,
  ) {}

  async list(userId: string, query: ActivityQuery) {
    const page = await this.persistence.list({
      scope: query.scope === "following" ? "FOLLOWING" : "ALL",
      type: query.type ?? null,
      cursor: query.cursor ?? null,
      limit: query.limit,
      userId,
    });
    return { data: page };
  }
}
