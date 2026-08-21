export type NewChapterNotificationEvent = Readonly<{
  id: string;
  seriesId: string | null;
  seriesSlug: string;
  seriesTitle: string;
  createdAt: Date;
  chapters: readonly Readonly<{
    id: string;
    numberLabel: string;
  }>[];
  processedAt: Date | null;
}>;

export type NotificationFanOutBatchResult = Readonly<{
  created: number;
  deliveriesCreated: number;
  eligible: number;
  nextCursor: string | null;
}>;

export interface NotificationFanOutPersistence {
  loadNewChapterEvent(
    eventId: string,
  ): Promise<NewChapterNotificationEvent | null>;
  createNewChapterNotificationBatch(
    event: NewChapterNotificationEvent,
    afterEntryId: string | null,
    batchSize: number,
  ): Promise<NotificationFanOutBatchResult>;
  markEventProcessed(eventId: string, processedAt: Date): Promise<void>;
}
