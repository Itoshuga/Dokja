import type { Clock } from "../catalog/contracts.js";
import { systemClock } from "../catalog/contracts.js";
import type { NotificationFanOutPersistence } from "./contracts.js";

export type NewChapterNotificationFanOutResult = Readonly<{
  eventId: string;
  eligibleUsers: number;
  notificationsCreated: number;
  pushDeliveriesCreated: number;
  alreadyProcessed: boolean;
}>;

export class CreateNewChapterNotificationsService {
  constructor(
    private readonly persistence: NotificationFanOutPersistence,
    private readonly batchSize = 500,
    private readonly clock: Clock = systemClock,
  ) {
    if (!Number.isInteger(batchSize) || batchSize < 1) {
      throw new Error("La taille de batch notifications doit être positive.");
    }
  }

  async execute(eventId: string): Promise<NewChapterNotificationFanOutResult> {
    const event = await this.persistence.loadNewChapterEvent(eventId);
    if (!event) throw new Error(`Événement outbox introuvable : ${eventId}`);
    if (event.processedAt) {
      return {
        eventId,
        eligibleUsers: 0,
        notificationsCreated: 0,
        pushDeliveriesCreated: 0,
        alreadyProcessed: true,
      };
    }

    let cursor: string | null = null;
    let eligibleUsers = 0;
    let notificationsCreated = 0;
    let pushDeliveriesCreated = 0;
    do {
      const batch = await this.persistence.createNewChapterNotificationBatch(
        event,
        cursor,
        this.batchSize,
      );
      eligibleUsers += batch.eligible;
      notificationsCreated += batch.created;
      pushDeliveriesCreated += batch.deliveriesCreated;
      cursor = batch.nextCursor;
    } while (cursor);

    await this.persistence.markEventProcessed(eventId, this.clock.now());
    return {
      eventId,
      eligibleUsers,
      notificationsCreated,
      pushDeliveriesCreated,
      alreadyProcessed: false,
    };
  }
}
