import { z } from "zod";

const optionalText = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim().length === 0 ? null : value,
  z.string().trim().min(1).nullable().optional(),
);
const optionalRawText = z.string().nullable().optional();

const imageSchema = z
  .object({
    url: z
      .object({
        original: optionalText,
        thumb: optionalText,
      })
      .nullable()
      .optional(),
    height: z.number().int().nonnegative().nullable().optional(),
    width: z.number().int().nonnegative().nullable().optional(),
  })
  .passthrough()
  .nullable()
  .optional();

const seriesSummarySchema = z
  .object({
    series_id: z.number().int().positive(),
    title: z.string().trim().min(1),
    url: optionalText,
    description: optionalText,
    image: imageSchema,
    type: optionalText,
    year: optionalText,
  })
  .passthrough();

export const mangaUpdatesSearchResponseSchema = z
  .object({
    total_hits: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    per_page: z.number().int().positive(),
    results: z.array(
      z
        .object({
          record: seriesSummarySchema,
          hit_title: optionalText,
        })
        .passthrough(),
    ),
  })
  .passthrough();

export const mangaUpdatesSeriesSchema = seriesSummarySchema.extend({
  associated: z
    .array(
      z
        .object({
          title: z.string().trim().min(1),
        })
        .passthrough(),
    )
    .nullable()
    .optional(),
  status: optionalText,
  completed: z.boolean().nullable().optional(),
});

const mangaUpdatesReleaseGroupSchema = z
  .object({
    name: optionalRawText,
    group_id: z.number().int().positive().nullable().optional(),
    url: optionalRawText,
  })
  .passthrough();

export const mangaUpdatesReleaseSchema = z
  .object({
    id: z.number().int().positive(),
    chapter: optionalRawText,
    volume: optionalRawText,
    groups: z.array(mangaUpdatesReleaseGroupSchema).nullable().optional(),
    release_date: optionalRawText,
  })
  .passthrough();

export const mangaUpdatesReleaseSearchResponseSchema = z
  .object({
    total_hits: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    per_page: z.number().int().positive(),
    results: z.array(
      z
        .object({
          record: mangaUpdatesReleaseSchema,
        })
        .passthrough(),
    ),
  })
  .passthrough();

export type MangaUpdatesSearchResponse = z.infer<
  typeof mangaUpdatesSearchResponseSchema
>;
export type MangaUpdatesSearchResultDto =
  MangaUpdatesSearchResponse["results"][number];
export type MangaUpdatesSeriesDto = z.infer<typeof mangaUpdatesSeriesSchema>;
export type MangaUpdatesReleaseDto = z.infer<typeof mangaUpdatesReleaseSchema>;
export type MangaUpdatesReleaseSearchResponse = z.infer<
  typeof mangaUpdatesReleaseSearchResponseSchema
>;
