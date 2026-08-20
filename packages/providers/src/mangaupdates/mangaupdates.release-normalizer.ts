import type {
  CanonicalReleaseCandidate,
  CanonicalReleaseGroup,
} from "@dokja/domain";

import type { ReleaseNormalizer } from "../contracts/series-provider.js";
import type { MangaUpdatesReleaseDto } from "./mangaupdates.schemas.js";

function optionalText(value: string | null | undefined): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function releaseDate(value: string | null | undefined): string | null {
  const normalized = optionalText(value);
  if (!normalized || !/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return null;

  const [year, month, day] = normalized.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 0, (month ?? 0) - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return normalized;
}

function groups(dto: MangaUpdatesReleaseDto): CanonicalReleaseGroup[] {
  const seen = new Set<string>();

  return (dto.groups ?? []).flatMap((group) => {
    const name = optionalText(group.name);
    if (!name) return [];

    const externalId = group.group_id ? String(group.group_id) : null;
    const key = externalId ?? name.toLocaleLowerCase("en-US");
    if (seen.has(key)) return [];
    seen.add(key);

    return [
      {
        externalId,
        name,
        externalUrl: optionalText(group.url),
      },
    ];
  });
}

export class MangaUpdatesReleaseNormalizer implements ReleaseNormalizer<MangaUpdatesReleaseDto> {
  normalizeRelease(dto: MangaUpdatesReleaseDto): CanonicalReleaseCandidate {
    return {
      provider: "MANGA_UPDATES",
      externalId: String(dto.id),
      chapterLabel: optionalText(dto.chapter) ?? "",
      volumeLabel: optionalText(dto.volume),
      releasedOn: releaseDate(dto.release_date),
      groups: groups(dto),
    };
  }
}
