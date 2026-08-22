import { z } from "zod";

const libraryStatusSchema = z.enum([
  "READING",
  "PLANNED",
  "PAUSED",
  "COMPLETED",
  "DROPPED",
]);

export const seriesDetailQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().min(20).max(100).default(50),
    chapter: z.uuid().optional(),
  })
  .strict();

export const chapterProgressBodySchema = z
  .object({ read: z.boolean() })
  .strict();

export const readThroughBodySchema = z.object({ chapterId: z.uuid() }).strict();

export const chapterPickerQuerySchema = z
  .object({
    q: z.string().trim().max(80).default(""),
    limit: z.coerce.number().int().min(1).max(30).default(20),
  })
  .strict();

export const initialProgressBodySchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("PLANNED") }).strict(),
  z.object({ mode: z.literal("READING"), chapterId: z.uuid() }).strict(),
  z.object({ mode: z.literal("FINISHED") }).strict(),
]);

export const libraryQuerySchema = z
  .object({
    status: libraryStatusSchema.optional(),
    q: z.string().trim().max(100).default(""),
    sort: z
      .enum([
        "RECENTLY_READ",
        "RECENTLY_UPDATED",
        "RECENTLY_ADDED",
        "TITLE",
        "PROGRESS",
      ])
      .default("RECENTLY_READ"),
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().min(12).max(50).default(24),
  })
  .strict();

export const addLibraryBodySchema = z
  .object({ seriesId: z.uuid(), status: libraryStatusSchema.optional() })
  .strict();
export const updateLibraryBodySchema = z
  .object({ status: libraryStatusSchema })
  .strict();
export const notificationPreferenceBodySchema = z
  .object({ enabled: z.boolean() })
  .strict();

export type SeriesDetailQuery = z.infer<typeof seriesDetailQuerySchema>;
export type LibraryQuery = z.infer<typeof libraryQuerySchema>;
export type ChapterProgressBody = z.infer<typeof chapterProgressBodySchema>;
export type ReadThroughBody = z.infer<typeof readThroughBodySchema>;
export type ChapterPickerQuery = z.infer<typeof chapterPickerQuerySchema>;
export type InitialProgressBody = z.infer<typeof initialProgressBodySchema>;
export type AddLibraryBody = z.infer<typeof addLibraryBodySchema>;
export type UpdateLibraryBody = z.infer<typeof updateLibraryBodySchema>;
export type NotificationPreferenceBody = z.infer<
  typeof notificationPreferenceBodySchema
>;
