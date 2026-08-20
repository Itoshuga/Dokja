import assert from "node:assert/strict";
import test from "node:test";

import {
  MangaUpdatesNormalizer,
  MangaUpdatesReleaseNormalizer,
} from "../src/index.js";
import type {
  MangaUpdatesReleaseDto,
  MangaUpdatesSeriesDto,
} from "../src/index.js";
import {
  mangaUpdatesReleaseFixture,
  mangaUpdatesSearchFixture,
  mangaUpdatesSeriesFixture,
} from "./fixtures/mangaupdates.js";

const normalizer = new MangaUpdatesNormalizer();
const releaseNormalizer = new MangaUpdatesReleaseNormalizer();

test("search results are adapted to a stable provider-neutral contract", () => {
  const result = normalizer.normalizeSearchSeries(
    mangaUpdatesSearchFixture.results[0],
  );

  assert.deepEqual(result, {
    provider: "MANGA_UPDATES",
    externalId: "11398765432",
    title: "Solo Leveling",
    matchedTitle: "Solo Leveling",
    description: "A hunter receives a mysterious power.",
    type: "MANHWA",
    publicationYear: 2018,
    coverUrl: "https://cdn.mangaupdates.com/image/solo-leveling.jpg",
    externalUrl:
      "https://www.mangaupdates.com/series/11398765432/solo-leveling",
  });
});

test("detail normalization maps canonical fields and deduplicates titles", () => {
  const result = normalizer.normalizeSeries(mangaUpdatesSeriesFixture);

  assert.equal(result.series.slug, "solo-leveling-mu-11398765432");
  assert.equal(result.series.type, "MANHWA");
  assert.equal(result.series.status, "COMPLETED");
  assert.equal(result.series.originalLanguage, "ko");
  assert.equal(result.series.publicationYear, 2018);
  assert.deepEqual(result.series.alternativeTitles, [
    {
      language: "und",
      title: "Na Honjaman Level Up",
      type: "ALTERNATIVE",
    },
    {
      language: "und",
      title: "I Alone Level Up",
      type: "ALTERNATIVE",
    },
  ]);
  assert.equal(result.source.provider, "MANGA_UPDATES");
  assert.equal(result.source.externalId, "11398765432");
  assert.deepEqual(result.source.rawData, mangaUpdatesSeriesFixture);
  assert.ok(result.source.lastSyncedAt instanceof Date);
});

test("unknown source values fall back safely and optional fields stay nullable", () => {
  const dto = {
    series_id: 42,
    title: "作品",
    type: "Future format",
    status: "Status to be announced",
    completed: false,
  } satisfies MangaUpdatesSeriesDto;

  const result = normalizer.normalizeSeries(dto);

  assert.equal(result.series.slug, "series-mu-42");
  assert.equal(result.series.type, "OTHER");
  assert.equal(result.series.status, "UNKNOWN");
  assert.equal(result.series.originalLanguage, null);
  assert.equal(result.series.publicationYear, null);
  assert.equal(result.series.coverUrl, null);
  assert.deepEqual(result.series.alternativeTitles, []);
});

test("status heuristics recognize ongoing, hiatus and cancellation", () => {
  const base = {
    series_id: 1,
    title: "Status test",
    type: "Manga",
  } satisfies MangaUpdatesSeriesDto;

  assert.equal(
    normalizer.normalizeSeries({ ...base, status: "Ongoing" }).series.status,
    "ONGOING",
  );
  assert.equal(
    normalizer.normalizeSeries({ ...base, status: "On Hiatus" }).series.status,
    "HIATUS",
  );
  assert.equal(
    normalizer.normalizeSeries({ ...base, status: "Discontinued" }).series
      .status,
    "CANCELLED",
  );
});

test("release normalization keeps source labels, date and all groups", () => {
  const result = releaseNormalizer.normalizeRelease(
    mangaUpdatesReleaseFixture.results[0].record,
  );

  assert.deepEqual(result, {
    provider: "MANGA_UPDATES",
    externalId: "549206",
    chapterLabel: "0",
    volumeLabel: "1",
    releasedOn: "2019-06-14",
    groups: [
      {
        externalId: "65509468756",
        name: "SukiDevil Scans",
        externalUrl:
          "https://www.mangaupdates.com/group/u3en9lg/sukidevil-scans",
      },
    ],
  });
});

test("release optional and invalid ancillary fields degrade safely", () => {
  const dto = {
    id: 42,
    chapter: " 10.50 ",
    volume: null,
    release_date: "2026-02-30",
    groups: [{ name: " " }, { name: "Group A" }, { name: "Group A" }],
  } satisfies MangaUpdatesReleaseDto;

  const result = releaseNormalizer.normalizeRelease(dto);

  assert.equal(result.chapterLabel, "10.50");
  assert.equal(result.volumeLabel, null);
  assert.equal(result.releasedOn, null);
  assert.deepEqual(result.groups, [
    {
      externalId: null,
      name: "Group A",
      externalUrl: null,
    },
  ]);
});
