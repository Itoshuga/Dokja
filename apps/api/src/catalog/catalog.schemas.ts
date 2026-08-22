import { PROVIDERS } from "@dokja/domain";
import { z } from "zod";

export const searchSeriesQuerySchema = z
  .object({
    q: z.string().trim().min(2).max(200),
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().min(25).max(100).default(25),
  })
  .strict();

export const importSeriesBodySchema = z
  .object({
    provider: z.enum(PROVIDERS),
    externalId: z
      .string()
      .trim()
      .regex(/^\d{1,32}$/),
  })
  .strict();

export const landingCoversQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(12).max(40).default(38),
  })
  .strict();

export type SearchSeriesQuery = z.infer<typeof searchSeriesQuerySchema>;
export type ImportSeriesBody = z.infer<typeof importSeriesBodySchema>;
export type LandingCoversQuery = z.infer<typeof landingCoversQuerySchema>;
