import type {
  ProviderPage,
  ProviderReleaseBatch,
  ProviderSeriesSearch,
} from "../contracts/series-provider.js";
import type {
  ReleaseProvider,
  SeriesProvider,
} from "../contracts/series-provider.js";
import {
  ProviderNotFoundError,
  ProviderRateLimitError,
  ProviderResponseError,
  ProviderTimeoutError,
  ProviderUnavailableError,
} from "../errors.js";
import { mangaUpdatesMetadata } from "./metadata.js";
import {
  mangaUpdatesReleaseSearchResponseSchema,
  mangaUpdatesSearchResponseSchema,
  mangaUpdatesSeriesSchema,
} from "./mangaupdates.schemas.js";
import type {
  MangaUpdatesReleaseDto,
  MangaUpdatesSearchResultDto,
  MangaUpdatesSeriesDto,
} from "./mangaupdates.schemas.js";

export const MANGAUPDATES_DEFAULT_BASE_URL = "https://api.mangaupdates.com/v1";
export const MANGAUPDATES_DEFAULT_TIMEOUT_MS = 8_000;
export const MANGAUPDATES_DEFAULT_RELEASE_MAX_PAGES = 20;
export const MANGAUPDATES_DEFAULT_RELEASE_PAGE_DELAY_MS = 250;

export type MangaUpdatesClientOptions = Readonly<{
  baseUrl?: string;
  timeoutMs?: number;
  releaseMaxPages?: number;
  releasePageDelayMs?: number;
  fetch?: typeof fetch;
}>;

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;

  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);

  const date = Date.parse(value);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, Math.ceil((date - Date.now()) / 1_000));
}

export class MangaUpdatesClient
  implements
    SeriesProvider<MangaUpdatesSearchResultDto, MangaUpdatesSeriesDto>,
    ReleaseProvider<MangaUpdatesReleaseDto>
{
  readonly metadata = mangaUpdatesMetadata;

  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly releaseMaxPages: number;
  private readonly releasePageDelayMs: number;
  private readonly fetchImplementation: typeof fetch;

  constructor(options: MangaUpdatesClientOptions = {}) {
    const baseUrl = options.baseUrl ?? MANGAUPDATES_DEFAULT_BASE_URL;
    const parsedBaseUrl = new URL(baseUrl);

    if (!["http:", "https:"].includes(parsedBaseUrl.protocol)) {
      throw new TypeError("L'URL de base MangaUpdates doit utiliser HTTP(S).");
    }

    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? MANGAUPDATES_DEFAULT_TIMEOUT_MS;
    this.releaseMaxPages =
      options.releaseMaxPages ?? MANGAUPDATES_DEFAULT_RELEASE_MAX_PAGES;
    this.releasePageDelayMs =
      options.releasePageDelayMs ?? MANGAUPDATES_DEFAULT_RELEASE_PAGE_DELAY_MS;
    this.fetchImplementation = options.fetch ?? globalThis.fetch;

    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs <= 0) {
      throw new TypeError(
        "Le timeout MangaUpdates doit être un entier positif.",
      );
    }
    if (!Number.isInteger(this.releaseMaxPages) || this.releaseMaxPages < 1) {
      throw new TypeError(
        "La limite de pages Releases MangaUpdates doit être un entier positif.",
      );
    }
    if (
      !Number.isInteger(this.releasePageDelayMs) ||
      this.releasePageDelayMs < 0
    ) {
      throw new TypeError(
        "L'espacement des pages Releases MangaUpdates doit être un entier positif ou nul.",
      );
    }
  }

  async searchSeries(
    input: ProviderSeriesSearch,
  ): Promise<ProviderPage<MangaUpdatesSearchResultDto>> {
    const page = input.page ?? 1;
    const perPage = input.limit ?? 25;
    const query = input.query.trim();

    if (!query) throw new TypeError("La recherche MangaUpdates est vide.");
    if (!Number.isInteger(page) || page < 1) {
      throw new TypeError("La page MangaUpdates doit être un entier positif.");
    }
    if (!Number.isInteger(perPage) || perPage < 25 || perPage > 100) {
      throw new TypeError(
        "La limite MangaUpdates doit être comprise entre 25 et 100.",
      );
    }

    const response = await this.request(
      "/series/search",
      {
        body: JSON.stringify({
          page,
          perpage: perPage,
          search: query,
          stype: "title",
        }),
        method: "POST",
      },
      mangaUpdatesSearchResponseSchema,
    );

    return {
      items: response.results,
      pagination: {
        page: response.page,
        perPage: response.per_page,
        totalItems: response.total_hits,
        totalPages: Math.ceil(response.total_hits / response.per_page),
      },
    };
  }

  async getSeries(externalId: string): Promise<MangaUpdatesSeriesDto> {
    if (!/^\d+$/.test(externalId)) {
      throw new TypeError("L'identifiant MangaUpdates doit être numérique.");
    }

    return this.request(
      `/series/${encodeURIComponent(externalId)}`,
      { method: "GET" },
      mangaUpdatesSeriesSchema,
    );
  }

  async getSeriesReleases(
    externalId: string,
  ): Promise<ProviderReleaseBatch<MangaUpdatesReleaseDto>> {
    if (!/^\d+$/.test(externalId)) {
      throw new TypeError("L'identifiant MangaUpdates doit être numérique.");
    }

    const items: MangaUpdatesReleaseDto[] = [];
    const perPage = 100;
    let page = 1;
    let pagesFetched = 0;
    let totalItems = 0;
    let totalPages = 0;
    let returnedPerPage = perPage;

    while (page <= this.releaseMaxPages) {
      const response = await this.request(
        "/releases/search",
        {
          body: JSON.stringify({
            asc: "desc",
            include_metadata: false,
            orderby: "date",
            page,
            perpage: perPage,
            search: externalId,
            search_type: "series",
          }),
          method: "POST",
        },
        mangaUpdatesReleaseSearchResponseSchema,
      );

      if (response.page !== page) {
        throw new ProviderResponseError(
          "La pagination MangaUpdates a renvoyé une page inattendue.",
          200,
        );
      }

      items.push(...response.results.map(({ record }) => record));
      pagesFetched += 1;
      totalItems = response.total_hits;
      returnedPerPage = response.per_page;
      totalPages =
        totalItems === 0 ? 0 : Math.ceil(totalItems / returnedPerPage);

      if (page >= totalPages || response.results.length === 0) break;
      page += 1;

      if (page <= this.releaseMaxPages && this.releasePageDelayMs > 0) {
        await new Promise((resolve) =>
          setTimeout(resolve, this.releasePageDelayMs),
        );
      }
    }

    return {
      items,
      pagination: {
        pagesFetched,
        perPage: returnedPerPage,
        totalItems,
        totalPages,
        truncated: totalPages > pagesFetched,
      },
    };
  }

  private async request<T>(
    path: string,
    init: RequestInit,
    schema: {
      safeParse(
        value: unknown,
      ): { success: true; data: T } | { success: false };
    },
  ): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    let response: Response;

    try {
      response = await this.fetchImplementation(`${this.baseUrl}${path}`, {
        ...init,
        headers: {
          Accept: "application/json",
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          ...init.headers,
        },
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new ProviderTimeoutError(
          `MangaUpdates n'a pas répondu dans le délai de ${this.timeoutMs} ms.`,
          { cause: error },
        );
      }

      throw new ProviderUnavailableError(
        "MangaUpdates est momentanément indisponible.",
        undefined,
        { cause: error },
      );
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) this.throwHttpError(response);

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (error) {
      throw new ProviderResponseError(
        "MangaUpdates a renvoyé une réponse non JSON.",
        response.status,
        { cause: error },
      );
    }

    const validation = schema.safeParse(payload);
    if (!validation.success) {
      throw new ProviderResponseError(
        "La réponse MangaUpdates ne respecte pas le contrat attendu.",
        response.status,
      );
    }

    return validation.data;
  }

  private throwHttpError(response: Response): never {
    if (response.status === 404) {
      throw new ProviderNotFoundError("Cette série MangaUpdates n'existe pas.");
    }

    if (response.status === 429) {
      throw new ProviderRateLimitError(
        "MangaUpdates limite temporairement les requêtes.",
        parseRetryAfter(response.headers.get("retry-after")),
      );
    }

    if (response.status === 408 || response.status >= 500) {
      throw new ProviderUnavailableError(
        "MangaUpdates est momentanément indisponible.",
        response.status,
      );
    }

    throw new ProviderResponseError(
      `MangaUpdates a refusé la requête (HTTP ${response.status}).`,
      response.status,
    );
  }
}
