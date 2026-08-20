import { z } from "zod";

export const seriesDetailQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().min(20).max(100).default(50),
  })
  .strict();

export const chapterProgressBodySchema = z
  .object({ read: z.boolean() })
  .strict();

export const readThroughBodySchema = z.object({ chapterId: z.uuid() }).strict();

export const addLibraryBodySchema = z.object({ seriesId: z.uuid() }).strict();

export type SeriesDetailQuery = z.infer<typeof seriesDetailQuerySchema>;
export type ChapterProgressBody = z.infer<typeof chapterProgressBodySchema>;
export type ReadThroughBody = z.infer<typeof readThroughBodySchema>;
export type AddLibraryBody = z.infer<typeof addLibraryBodySchema>;
