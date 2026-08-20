import type {
  CanonicalSeriesImport,
  SeriesStatus,
  SeriesType,
} from "@dokja/domain";

import type {
  ProviderSeriesSearchResult,
  SeriesNormalizer,
} from "../contracts/series-provider.js";
import type {
  MangaUpdatesSearchResultDto,
  MangaUpdatesSeriesDto,
} from "./mangaupdates.schemas.js";

const TYPE_MAP: Readonly<Record<string, SeriesType>> = {
  comic: "COMIC",
  french: "BANDE_DESSINEE",
  german: "COMIC",
  indonesian: "COMIC",
  manga: "MANGA",
  manhua: "MANHUA",
  manhwa: "MANHWA",
  malaysian: "COMIC",
  nordic: "COMIC",
  novel: "LIGHT_NOVEL",
  oel: "COMIC",
  spanish: "COMIC",
  thai: "COMIC",
  vietnamese: "COMIC",
  webtoon: "WEBTOON",
};

const LANGUAGE_MAP: Readonly<Record<string, string>> = {
  filipino: "tl",
  french: "fr",
  german: "de",
  indonesian: "id",
  manga: "ja",
  manhua: "zh",
  manhwa: "ko",
  malaysian: "ms",
  oel: "en",
  spanish: "es",
  thai: "th",
  vietnamese: "vi",
};

function normalizeKey(value: string | null | undefined): string {
  return value?.trim().toLocaleLowerCase("en-US") ?? "";
}

function mapType(value: string | null | undefined): SeriesType {
  return TYPE_MAP[normalizeKey(value)] ?? "OTHER";
}

function mapStatus(dto: MangaUpdatesSeriesDto): SeriesStatus {
  if (dto.completed === true) return "COMPLETED";

  const status = normalizeKey(dto.status);
  if (/\b(complete|completed|finished)\b/.test(status)) return "COMPLETED";
  if (/\b(hiatus|inactive|paused)\b/.test(status)) return "HIATUS";
  if (/\b(cancelled|canceled|discontinued|axed)\b/.test(status)) {
    return "CANCELLED";
  }
  if (/\b(ongoing|publishing|active)\b/.test(status)) return "ONGOING";
  return "UNKNOWN";
}

function publicationYear(value: string | null | undefined): number | null {
  const match = value?.match(/\b(?:18|19|20|21)\d{2}\b/);
  return match ? Number(match[0]) : null;
}

function coverUrl(
  dto: MangaUpdatesSeriesDto | MangaUpdatesSearchResultDto["record"],
): string | null {
  return dto.image?.url?.original ?? dto.image?.url?.thumb ?? null;
}

function slugify(title: string, externalId: string): string {
  const titlePart = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("en-US")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  return `${titlePart || "series"}-mu-${externalId}`;
}

export class MangaUpdatesNormalizer implements SeriesNormalizer<
  MangaUpdatesSearchResultDto,
  MangaUpdatesSeriesDto
> {
  normalizeSearchSeries(
    dto: MangaUpdatesSearchResultDto,
  ): ProviderSeriesSearchResult {
    const externalId = String(dto.record.series_id);

    return {
      provider: "MANGA_UPDATES",
      externalId,
      title: dto.record.title,
      matchedTitle: dto.hit_title ?? null,
      description: dto.record.description ?? null,
      type: mapType(dto.record.type),
      publicationYear: publicationYear(dto.record.year),
      coverUrl: coverUrl(dto.record),
      externalUrl: dto.record.url ?? null,
    };
  }

  normalizeSeries(dto: MangaUpdatesSeriesDto): CanonicalSeriesImport {
    const externalId = String(dto.series_id);
    const seenTitles = new Set([normalizeKey(dto.title)]);
    const alternativeTitles = (dto.associated ?? []).flatMap(({ title }) => {
      const normalizedTitle = title.trim();
      const key = normalizeKey(normalizedTitle);

      if (!normalizedTitle || seenTitles.has(key)) return [];
      seenTitles.add(key);
      return [
        {
          language: "und",
          title: normalizedTitle,
          type: "ALTERNATIVE" as const,
        },
      ];
    });

    return {
      series: {
        slug: slugify(dto.title, externalId),
        title: dto.title,
        description: dto.description ?? null,
        type: mapType(dto.type),
        status: mapStatus(dto),
        originalLanguage: LANGUAGE_MAP[normalizeKey(dto.type)] ?? null,
        publicationYear: publicationYear(dto.year),
        coverUrl: coverUrl(dto),
        alternativeTitles,
      },
      source: {
        provider: "MANGA_UPDATES",
        externalId,
        externalUrl:
          dto.url ?? `https://www.mangaupdates.com/series/${externalId}`,
        rawData: dto,
        lastSyncedAt: new Date(),
      },
    };
  }
}

export const mangaUpdatesMappings = {
  language: LANGUAGE_MAP,
  type: TYPE_MAP,
} as const;
