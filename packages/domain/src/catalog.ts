export const SERIES_TYPES = [
  "MANGA",
  "MANHWA",
  "MANHUA",
  "COMIC",
  "BANDE_DESSINEE",
  "WEBTOON",
  "LIGHT_NOVEL",
  "OTHER",
] as const;

export type SeriesType = (typeof SERIES_TYPES)[number];

export const SERIES_STATUSES = [
  "ONGOING",
  "COMPLETED",
  "HIATUS",
  "CANCELLED",
  "UNKNOWN",
] as const;

export type SeriesStatus = (typeof SERIES_STATUSES)[number];

export const SERIES_TITLE_TYPES = [
  "ALTERNATIVE",
  "OFFICIAL",
  "ROMANIZED",
] as const;

export type SeriesTitleType = (typeof SERIES_TITLE_TYPES)[number];

export const LIBRARY_STATUSES = [
  "READING",
  "PLANNED",
  "COMPLETED",
  "PAUSED",
  "DROPPED",
] as const;

export type LibraryStatus = (typeof LIBRARY_STATUSES)[number];

/**
 * Product default for a newly-discovered chapter. The persisted boolean can
 * still be changed per series; this function is the single source of truth
 * whenever a library status is created or changed.
 */
export function defaultNewChapterNotifications(status: LibraryStatus) {
  return status === "READING";
}

export const PROVIDERS = [
  "MANGA_UPDATES",
  "MANGADEX",
  "ANILIST",
  "MYANIMELIST",
  "COMICVINE",
] as const;

export type Provider = (typeof PROVIDERS)[number];

export type CanonicalSeriesTitleInput = Readonly<{
  title: string;
  language: string;
  type: SeriesTitleType;
}>;

export type CanonicalSeriesInput = Readonly<{
  slug: string;
  title: string;
  description?: string | null;
  type: SeriesType;
  status: SeriesStatus;
  originalLanguage?: string | null;
  publicationYear?: number | null;
  coverUrl?: string | null;
  alternativeTitles?: readonly CanonicalSeriesTitleInput[];
}>;

export type CanonicalChapterInput = Readonly<{
  seriesId: string;
  numberLabel: string;
  number: string;
  volume?: string | null;
  variant?: string;
  title?: string | null;
  publishedAt?: Date | null;
}>;

export type ExternalSeriesReference = Readonly<{
  provider: Provider;
  externalId: string;
  externalUrl?: string | null;
  rawData?: unknown;
  lastSyncedAt?: Date | null;
}>;

export type CanonicalSeriesImport = Readonly<{
  series: CanonicalSeriesInput;
  source: ExternalSeriesReference;
}>;
