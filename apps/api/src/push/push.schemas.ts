import { z } from "zod";

const pushEndpointSchema = z
  .url()
  .max(4096)
  .refine((value) => value.startsWith("https://"), {
    message: "L’endpoint Push doit utiliser HTTPS.",
  });

const pushKeySchema = z
  .string()
  .min(16)
  .max(256)
  .regex(/^[A-Za-z0-9_-]+$/);

export const pushSubscriptionSchema = z
  .object({
    endpoint: pushEndpointSchema,
    expirationTime: z.number().nonnegative().nullable().optional(),
    keys: z
      .object({
        auth: pushKeySchema.max(128),
        p256dh: pushKeySchema,
      })
      .strict(),
  })
  .strict();

export const pushEndpointBodySchema = z
  .object({ endpoint: pushEndpointSchema })
  .strict();

export type PushSubscriptionBody = z.infer<typeof pushSubscriptionSchema>;
export type PushEndpointBody = z.infer<typeof pushEndpointBodySchema>;
