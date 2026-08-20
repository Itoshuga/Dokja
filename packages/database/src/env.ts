import { z } from "zod";

const databaseEnvSchema = z.object({
  DATABASE_URL: z.url({
    error: "DATABASE_URL doit être une URL PostgreSQL valide.",
  }),
});

export function getDatabaseEnvironment() {
  const result = databaseEnvSchema.safeParse(process.env);

  if (!result.success) {
    throw new Error(
      `Configuration base de données invalide :\n${z.prettifyError(result.error)}`,
    );
  }

  return result.data;
}
