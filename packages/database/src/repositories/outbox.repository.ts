import { asc, eq, isNull } from "drizzle-orm";

import type { Database } from "../client.js";
import { outboxEvents } from "../schema/notifications.js";

export class OutboxRepository {
  constructor(private readonly db: Database) {}

  async listPending(limit: number): Promise<readonly string[]> {
    const rows = await this.db
      .select({ id: outboxEvents.id })
      .from(outboxEvents)
      .where(isNull(outboxEvents.processedAt))
      .orderBy(asc(outboxEvents.createdAt))
      .limit(limit);
    return rows.map(({ id }) => id);
  }

  async markDispatched(eventId: string, dispatchedAt: Date): Promise<void> {
    await this.db
      .update(outboxEvents)
      .set({ dispatchedAt })
      .where(eq(outboxEvents.id, eventId));
  }
}
