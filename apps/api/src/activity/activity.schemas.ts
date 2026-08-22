import { z } from "zod";

export const activityQuerySchema = z
  .object({
    scope: z.enum(["following", "all"]).default("following"),
    type: z.enum(["MANGA", "MANHWA", "MANHUA"]).optional(),
    cursor: z.string().min(1).max(500).optional(),
    limit: z.coerce.number().int().min(10).max(50).default(20),
  })
  .strict();

export type ActivityQuery = z.infer<typeof activityQuerySchema>;
