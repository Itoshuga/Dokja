export const ACTIVITY_DATE_SOURCES = ["PUBLISHED", "DISCOVERED"] as const;

export const READING_ACTIVITY_TYPES = [
  "LIBRARY_ADDED",
  "LIBRARY_STATUS_CHANGED",
  "CHAPTER_PROGRESS_SET",
  "CHAPTERS_MARKED_READ_THROUGH",
  "INITIAL_PROGRESS_SET",
] as const;

export const INITIAL_PROGRESS_MODES = [
  "PLANNED",
  "READING",
  "FINISHED",
] as const;

export const PROGRESS_CONTEXTS = ["USER_ACTION", "INITIAL_PROGRESS"] as const;

export type ActivityDateSource = (typeof ACTIVITY_DATE_SOURCES)[number];
export type ReadingActivityType = (typeof READING_ACTIVITY_TYPES)[number];
export type InitialProgressMode = (typeof INITIAL_PROGRESS_MODES)[number];
export type ProgressContext = (typeof PROGRESS_CONTEXTS)[number];

export type EffectiveActivityDate = Readonly<{
  activityAt: Date;
  dateSource: ActivityDateSource;
}>;

export function effectiveActivityDate(
  publishedAt: Date | null | undefined,
  discoveredAt: Date,
): EffectiveActivityDate {
  return publishedAt
    ? { activityAt: publishedAt, dateSource: "PUBLISHED" }
    : { activityAt: discoveredAt, dateSource: "DISCOVERED" };
}
