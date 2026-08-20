import {
  compareDecimalLabels,
  parseChapterNumberLabel,
  parseVolumeLabel,
} from "./chapter-number.js";
import type { CanonicalNumber } from "./chapter-number.js";
import type {
  CanonicalReleaseCandidate,
  ChapterResolution,
  ReleaseResolutionReason,
  ResolvedChapter,
  UnresolvedRelease,
} from "./releases.js";

type ChapterBucket = {
  number: CanonicalNumber;
  volume: CanonicalNumber | null;
  releases: CanonicalReleaseCandidate[];
};

function mappingSignature(candidate: CanonicalReleaseCandidate): string {
  return `${candidate.chapterLabel.trim()}\u0000${candidate.volumeLabel?.trim() ?? ""}`;
}

function unresolved(
  candidate: CanonicalReleaseCandidate,
  reason: ReleaseResolutionReason,
): UnresolvedRelease {
  return {
    provider: candidate.provider,
    externalId: candidate.externalId,
    chapterLabel: candidate.chapterLabel,
    reason,
  };
}

function earliestReleaseDate(
  candidates: readonly CanonicalReleaseCandidate[],
): Date | null {
  const values = candidates
    .flatMap((candidate) =>
      candidate.releasedOn ? [candidate.releasedOn] : [],
    )
    .sort();
  return values[0] ? new Date(`${values[0]}T00:00:00.000Z`) : null;
}

function chapterFailureReason(
  reason: "EMPTY" | "FORMAT" | "OUT_OF_RANGE" | "NON_POSITIVE",
): ReleaseResolutionReason {
  if (reason === "EMPTY") return "MISSING_CHAPTER";
  if (reason === "OUT_OF_RANGE") return "CHAPTER_OUT_OF_RANGE";
  return "UNSUPPORTED_CHAPTER_LABEL";
}

function volumeFailureReason(
  reason: "EMPTY" | "FORMAT" | "OUT_OF_RANGE" | "NON_POSITIVE",
): ReleaseResolutionReason {
  return reason === "OUT_OF_RANGE" ? "VOLUME_OUT_OF_RANGE" : "INVALID_VOLUME";
}

export class ChapterResolver {
  resolve(
    seriesId: string,
    candidates: readonly CanonicalReleaseCandidate[],
  ): ChapterResolution {
    const occurrences = new Map<string, CanonicalReleaseCandidate[]>();
    for (const candidate of candidates) {
      const key = `${candidate.provider}:${candidate.externalId}`;
      const values = occurrences.get(key) ?? [];
      values.push(candidate);
      occurrences.set(key, values);
    }

    const uniqueCandidates: CanonicalReleaseCandidate[] = [];
    const unresolvedReleases: UnresolvedRelease[] = [];
    let duplicateReleaseCount = 0;

    for (const values of occurrences.values()) {
      const signatures = new Set(values.map(mappingSignature));
      if (signatures.size > 1) {
        unresolvedReleases.push(
          ...values.map((candidate) =>
            unresolved(candidate, "DUPLICATE_EXTERNAL_ID_CONFLICT"),
          ),
        );
        continue;
      }

      const [candidate] = values;
      if (candidate) uniqueCandidates.push(candidate);
      duplicateReleaseCount += Math.max(0, values.length - 1);
    }

    const buckets = new Map<string, ChapterBucket>();
    for (const candidate of uniqueCandidates) {
      const number = parseChapterNumberLabel(candidate.chapterLabel);
      if (!number.success) {
        unresolvedReleases.push(
          unresolved(candidate, chapterFailureReason(number.error.reason)),
        );
        continue;
      }

      let volume: CanonicalNumber | null = null;
      const rawVolume = candidate.volumeLabel?.trim();
      if (rawVolume && !/^0(?:\.0+)?$/.test(rawVolume)) {
        const parsedVolume = parseVolumeLabel(rawVolume);
        if (!parsedVolume.success) {
          unresolvedReleases.push(
            unresolved(
              candidate,
              volumeFailureReason(parsedVolume.error.reason),
            ),
          );
          continue;
        }
        volume = parsedVolume.value;
      }

      const key = `${number.value.label}\u0000${volume?.label ?? ""}`;
      const bucket = buckets.get(key) ?? {
        number: number.value,
        volume,
        releases: [],
      };
      bucket.releases.push(candidate);
      buckets.set(key, bucket);
    }

    const chapters: ResolvedChapter[] = [...buckets.values()]
      .sort((left, right) => {
        const chapterOrder = compareDecimalLabels(
          left.number.label,
          right.number.label,
        );
        if (chapterOrder !== 0) return chapterOrder;
        if (!left.volume && right.volume) return -1;
        if (left.volume && !right.volume) return 1;
        if (!left.volume || !right.volume) return 0;
        return compareDecimalLabels(left.volume.label, right.volume.label);
      })
      .map((bucket) => ({
        chapter: {
          seriesId,
          number: bucket.number.sortValue,
          numberLabel: bucket.number.label,
          volume: bucket.volume?.sortValue ?? null,
          variant: "main",
          title: null,
          publishedAt: earliestReleaseDate(bucket.releases),
        },
        releases: bucket.releases,
      }));

    return {
      chapters,
      receivedReleaseCount: candidates.length,
      resolvedReleaseCount: chapters.reduce(
        (total, chapter) => total + chapter.releases.length,
        0,
      ),
      unresolved: unresolvedReleases,
      duplicateReleaseCount,
    };
  }
}
