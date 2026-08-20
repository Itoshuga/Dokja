import { z } from "zod";

import { clientEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/client";

const seriesTypeSchema = z.enum([
  "MANGA",
  "MANHWA",
  "MANHUA",
  "COMIC",
  "BANDE_DESSINEE",
  "WEBTOON",
  "LIGHT_NOVEL",
  "OTHER",
]);
const seriesStatusSchema = z.enum([
  "ONGOING",
  "COMPLETED",
  "HIATUS",
  "CANCELLED",
  "UNKNOWN",
]);

const progressSchema = z.object({
  read: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  percentage: z.number().min(0).max(100),
  nextChapter: z.object({ id: z.uuid(), numberLabel: z.string() }).nullable(),
});

const seriesSummarySchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  type: seriesTypeSchema,
  coverUrl: z.string().url().nullable(),
});

const seriesDetailResponseSchema = z.object({
  data: z.object({
    series: seriesSummarySchema.extend({
      description: z.string().nullable(),
      status: seriesStatusSchema,
      originalLanguage: z.string().nullable(),
      publicationYear: z.number().int().nullable(),
      alternativeTitles: z.array(z.string()),
    }),
    inLibrary: z.boolean(),
    progress: progressSchema,
    chapters: z.array(
      z.object({
        id: z.uuid(),
        number: z.string(),
        numberLabel: z.string(),
        volume: z.string().nullable(),
        variant: z.string(),
        title: z.string().nullable(),
        publishedAt: z.string().nullable(),
        read: z.boolean(),
      }),
    ),
    pagination: z.object({
      page: z.number().int().positive(),
      perPage: z.number().int().positive(),
      totalItems: z.number().int().nonnegative(),
      totalPages: z.number().int().nonnegative(),
    }),
  }),
});

const libraryResponseSchema = z.object({
  data: z.array(
    z.object({
      entryId: z.uuid(),
      status: z.enum(["READING", "PLANNED", "COMPLETED", "PAUSED", "DROPPED"]),
      addedAt: z.string(),
      series: seriesSummarySchema,
      progress: progressSchema,
    }),
  ),
});

const searchResponseSchema = z.object({
  data: z.array(
    z.object({
      provider: z.literal("MANGA_UPDATES"),
      externalId: z.string(),
      title: z.string(),
      matchedTitle: z.string().nullable().optional(),
      description: z.string().nullable().optional(),
      type: seriesTypeSchema,
      publicationYear: z.number().int().nullable().optional(),
      coverUrl: z.string().url().nullable().optional(),
      externalUrl: z.string().url().nullable().optional(),
    }),
  ),
  pagination: z.object({
    page: z.number().int(),
    perPage: z.number().int(),
    totalItems: z.number().int(),
    totalPages: z.number().int(),
  }),
});

const importResponseSchema = z.object({
  data: z.object({
    created: z.boolean(),
    series: z.object({
      id: z.uuid(),
      slug: z.string(),
      title: z.string(),
      type: seriesTypeSchema,
      status: seriesStatusSchema,
    }),
    source: z.object({
      provider: z.string(),
      externalId: z.string(),
    }),
  }),
});

const mutationProgressResponseSchema = z.object({
  data: z.object({ progress: progressSchema }).passthrough(),
});

export type SeriesDetailResponse = z.infer<typeof seriesDetailResponseSchema>;
export type SeriesDetail = SeriesDetailResponse["data"];
export type SearchResult = z.infer<typeof searchResponseSchema>["data"][number];
export type LibraryItem = z.infer<typeof libraryResponseSchema>["data"][number];
export type Progress = z.infer<typeof progressSchema>;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
  ) {
    super(message);
  }
}

async function accessToken() {
  const { data } = await createClient().auth.getSession();
  return data.session?.access_token ?? null;
}

async function apiRequest<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
  authRequired = false,
): Promise<T> {
  const token = await accessToken();
  if (authRequired && !token) {
    throw new ApiError("Connectez-vous pour continuer.", 401, "AUTH_REQUIRED");
  }
  const response = await fetch(`${clientEnv.NEXT_PUBLIC_API_URL}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      message?: string;
      code?: string;
    } | null;
    throw new ApiError(
      body?.message ??
        (response.status === 401
          ? "Votre session a expiré. Reconnectez-vous."
          : "Le service est momentanément indisponible."),
      response.status,
      body?.code ?? null,
    );
  }
  return schema.parse(await response.json());
}

export const queryKeys = {
  explore: (query: string) => ["explore", query] as const,
  series: (slug: string) => ["series", slug] as const,
  library: ["library"] as const,
};

export function searchSeries(query: string) {
  return apiRequest(
    `/series/search?q=${encodeURIComponent(query)}&limit=25`,
    searchResponseSchema,
  );
}

export function importSeries(
  result: Pick<SearchResult, "provider" | "externalId">,
) {
  return apiRequest("/series/import", importResponseSchema, {
    method: "POST",
    body: JSON.stringify(result),
  });
}

export function getSeries(slug: string, page: number) {
  return apiRequest(
    `/series/${encodeURIComponent(slug)}?page=${page}&limit=50`,
    seriesDetailResponseSchema,
  );
}

export function getLibrary() {
  return apiRequest("/library", libraryResponseSchema, undefined, true);
}

export function addToLibrary(seriesId: string) {
  return apiRequest(
    "/library",
    z.object({
      data: z.object({ seriesId: z.uuid(), inLibrary: z.literal(true) }),
    }),
    { method: "POST", body: JSON.stringify({ seriesId }) },
    true,
  );
}

export function removeFromLibrary(seriesId: string) {
  return apiRequest(
    `/library/${seriesId}`,
    z.object({
      data: z.object({
        seriesId: z.uuid(),
        inLibrary: z.literal(false),
        progressPreserved: z.literal(true),
      }),
    }),
    { method: "DELETE" },
    true,
  );
}

export function setChapterProgress(chapterId: string, read: boolean) {
  return apiRequest(
    `/chapters/${chapterId}/progress`,
    mutationProgressResponseSchema,
    { method: "PUT", body: JSON.stringify({ read }) },
    true,
  );
}

export function readThrough(seriesId: string, chapterId: string) {
  return apiRequest(
    `/series/${seriesId}/progress/read-through`,
    mutationProgressResponseSchema,
    { method: "POST", body: JSON.stringify({ chapterId }) },
    true,
  );
}
