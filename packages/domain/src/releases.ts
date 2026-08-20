import type { CanonicalChapterInput, Provider } from "./catalog.js";

export type CanonicalReleaseGroup = Readonly<{
  externalId?: string | null;
  name: string;
  externalUrl?: string | null;
}>;

export type CanonicalReleaseCandidate = Readonly<{
  provider: Provider;
  externalId: string;
  chapterLabel: string;
  volumeLabel?: string | null;
  releasedOn?: string | null;
  groups: readonly CanonicalReleaseGroup[];
}>;

export const RELEASE_RESOLUTION_REASONS = [
  "MISSING_CHAPTER",
  "UNSUPPORTED_CHAPTER_LABEL",
  "CHAPTER_OUT_OF_RANGE",
  "INVALID_VOLUME",
  "VOLUME_OUT_OF_RANGE",
  "DUPLICATE_EXTERNAL_ID_CONFLICT",
] as const;

export type ReleaseResolutionReason =
  (typeof RELEASE_RESOLUTION_REASONS)[number];

export type UnresolvedRelease = Readonly<{
  provider: Provider;
  externalId: string;
  chapterLabel: string;
  reason: ReleaseResolutionReason;
}>;

export type ResolvedChapter = Readonly<{
  chapter: CanonicalChapterInput;
  releases: readonly CanonicalReleaseCandidate[];
}>;

export type ChapterResolution = Readonly<{
  chapters: readonly ResolvedChapter[];
  receivedReleaseCount: number;
  resolvedReleaseCount: number;
  unresolved: readonly UnresolvedRelease[];
  duplicateReleaseCount: number;
}>;
