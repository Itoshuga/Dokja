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
export const libraryStatusSchema = z.enum([
  "READING",
  "PLANNED",
  "PAUSED",
  "COMPLETED",
  "DROPPED",
]);
export const librarySortSchema = z.enum([
  "RECENTLY_READ",
  "RECENTLY_UPDATED",
  "RECENTLY_ADDED",
  "TITLE",
  "PROGRESS",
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
  status: seriesStatusSchema,
  coverUrl: z.string().url().nullable(),
});

const seriesDetailResponseSchema = z.object({
  data: z.object({
    series: seriesSummarySchema.extend({
      description: z.string().nullable(),
      originalLanguage: z.string().nullable(),
      publicationYear: z.number().int().nullable(),
      alternativeTitles: z.array(z.string()),
    }),
    inLibrary: z.boolean(),
    libraryStatus: libraryStatusSchema.nullable(),
    notifyNewChapters: z.boolean().nullable(),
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

const libraryItemSchema = z.object({
  entryId: z.uuid(),
  status: libraryStatusSchema,
  notifyNewChapters: z.boolean(),
  addedAt: z.string(),
  updatedAt: z.string(),
  lastReadAt: z.string().nullable(),
  latestChapterAt: z.string().nullable(),
  series: seriesSummarySchema,
  progress: progressSchema,
  remaining: z.number().int().nonnegative(),
  isUpToDate: z.boolean(),
});

const libraryResponseSchema = z.object({
  data: z.object({
    items: z.array(libraryItemSchema),
    continueReading: z.array(libraryItemSchema),
    counts: z.object({
      ALL: z.number().int().nonnegative(),
      READING: z.number().int().nonnegative(),
      PLANNED: z.number().int().nonnegative(),
      PAUSED: z.number().int().nonnegative(),
      COMPLETED: z.number().int().nonnegative(),
      DROPPED: z.number().int().nonnegative(),
    }),
    pagination: z.object({
      page: z.number().int().positive(),
      perPage: z.number().int().positive(),
      totalItems: z.number().int().nonnegative(),
      totalPages: z.number().int().nonnegative(),
    }),
  }),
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
  data: z
    .object({
      progress: progressSchema,
      libraryStatus: libraryStatusSchema.nullable(),
    })
    .passthrough(),
});

const notificationSchema = z.object({
  id: z.uuid(),
  type: z.literal("NEW_CHAPTER"),
  readAt: z.string().nullable(),
  createdAt: z.string(),
  series: z.object({
    id: z.uuid().nullable(),
    slug: z.string(),
    title: z.string(),
    coverUrl: z.string().url().nullable(),
  }),
  chapters: z.array(
    z.object({ id: z.uuid().nullable(), numberLabel: z.string() }),
  ),
});

const notificationsResponseSchema = z.object({
  data: z.object({
    items: z.array(notificationSchema),
    pagination: z.object({
      page: z.number().int().positive(),
      perPage: z.number().int().positive(),
      totalItems: z.number().int().nonnegative(),
      totalPages: z.number().int().nonnegative(),
    }),
  }),
});

const unreadCountResponseSchema = z.object({
  data: z.object({ count: z.number().int().nonnegative() }),
});

export type SeriesDetailResponse = z.infer<typeof seriesDetailResponseSchema>;
export type SeriesDetail = SeriesDetailResponse["data"];
export type SearchResult = z.infer<typeof searchResponseSchema>["data"][number];
export type LibraryItem = z.infer<typeof libraryItemSchema>;
export type LibraryResponse = z.infer<typeof libraryResponseSchema>;
export type LibraryStatus = z.infer<typeof libraryStatusSchema>;
export type LibrarySort = z.infer<typeof librarySortSchema>;
export type LibraryListParams = Readonly<{
  status: LibraryStatus | "ALL";
  query: string;
  sort: LibrarySort;
}>;
export type Progress = z.infer<typeof progressSchema>;
export type NotificationItem = z.infer<typeof notificationSchema>;
export type NotificationsResponse = z.infer<typeof notificationsResponseSchema>;
export type UnreadCountResponse = z.infer<typeof unreadCountResponseSchema>;
export type BrowserPushSubscription = Readonly<{
  endpoint: string;
  expirationTime?: number | null;
  keys: Readonly<{ auth: string; p256dh: string }>;
}>;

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
  seriesRoot: ["series"] as const,
  series: (slug: string, chapterId?: string) =>
    ["series", slug, chapterId ?? "start"] as const,
  library: ["library"] as const,
  libraryList: (params: LibraryListParams) =>
    ["library", "list", params] as const,
};

export const notificationKeys = {
  all: ["notifications"] as const,
  list: (page: number) => ["notifications", "list", page] as const,
  unreadCount: ["notifications", "unread-count"] as const,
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

export function getSeries(slug: string, page: number, chapterId?: string) {
  const params = new URLSearchParams({ page: String(page), limit: "50" });
  if (chapterId) params.set("chapter", chapterId);
  return apiRequest(
    `/series/${encodeURIComponent(slug)}?${params.toString()}`,
    seriesDetailResponseSchema,
  );
}

export function getLibrary(params: LibraryListParams, page = 1) {
  const search = new URLSearchParams({
    page: String(page),
    limit: "24",
    sort: params.sort,
  });
  if (params.status !== "ALL") search.set("status", params.status);
  if (params.query.trim()) search.set("q", params.query.trim());
  return apiRequest(
    `/library?${search.toString()}`,
    libraryResponseSchema,
    undefined,
    true,
  );
}

export function addToLibrary(seriesId: string, status?: LibraryStatus) {
  return apiRequest(
    "/library",
    z.object({
      data: z.object({
        seriesId: z.uuid(),
        inLibrary: z.literal(true),
        status: libraryStatusSchema,
        notifyNewChapters: z.boolean(),
      }),
    }),
    {
      method: "POST",
      body: JSON.stringify({ seriesId, ...(status ? { status } : {}) }),
    },
    true,
  );
}

export function updateLibraryStatus(seriesId: string, status: LibraryStatus) {
  return apiRequest(
    `/library/${seriesId}`,
    z.object({
      data: z.object({
        seriesId: z.uuid(),
        status: libraryStatusSchema,
        notifyNewChapters: z.boolean(),
      }),
    }),
    { method: "PATCH", body: JSON.stringify({ status }) },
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

export function setNewChapterNotifications(seriesId: string, enabled: boolean) {
  return apiRequest(
    `/library/${seriesId}/notifications`,
    z.object({
      data: z.object({
        seriesId: z.uuid(),
        notifyNewChapters: z.boolean(),
      }),
    }),
    { method: "PATCH", body: JSON.stringify({ enabled }) },
    true,
  );
}

export function getNotifications(page = 1) {
  return apiRequest(
    `/notifications?page=${page}&limit=20`,
    notificationsResponseSchema,
    undefined,
    true,
  );
}

export function getUnreadNotificationCount() {
  return apiRequest(
    "/notifications/unread-count",
    unreadCountResponseSchema,
    undefined,
    true,
  );
}

export function markNotificationRead(notificationId: string) {
  return apiRequest(
    `/notifications/${notificationId}/read`,
    z.object({
      data: z.object({ id: z.uuid(), readAt: z.string() }),
    }),
    { method: "PATCH" },
    true,
  );
}

export function markAllNotificationsRead() {
  return apiRequest(
    "/notifications/read-all",
    z.object({ data: z.object({ updated: z.number().int().nonnegative() }) }),
    { method: "POST" },
    true,
  );
}

export function getPushConfig() {
  return apiRequest(
    "/push/config",
    z.object({
      data: z.object({
        available: z.boolean(),
        publicKey: z.string().nullable(),
      }),
    }),
    undefined,
    true,
  );
}

export function registerPushSubscription(
  subscription: BrowserPushSubscription,
) {
  return apiRequest(
    "/push/subscriptions",
    z.object({
      data: z.object({
        id: z.uuid(),
        subscribed: z.literal(true),
        created: z.boolean(),
      }),
    }),
    { method: "POST", body: JSON.stringify(subscription) },
    true,
  );
}

export function getPushSubscriptionStatus(endpoint: string) {
  return apiRequest(
    "/push/subscriptions/status",
    z.object({ data: z.object({ subscribedThisDevice: z.boolean() }) }),
    { method: "POST", body: JSON.stringify({ endpoint }) },
    true,
  );
}

export function unregisterPushSubscription(endpoint: string) {
  return apiRequest(
    "/push/subscriptions",
    z.object({
      data: z.object({
        subscribed: z.literal(false),
        removed: z.boolean(),
      }),
    }),
    { method: "DELETE", body: JSON.stringify({ endpoint }) },
    true,
  );
}
