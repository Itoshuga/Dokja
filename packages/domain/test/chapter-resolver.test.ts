import assert from "node:assert/strict";
import test from "node:test";

import type { CanonicalReleaseCandidate } from "../src/index.js";
import { ChapterResolver } from "../src/index.js";

const seriesId = "00000000-0000-4000-8000-000000000001";

function release(
  externalId: string,
  chapterLabel: string,
  overrides: Partial<CanonicalReleaseCandidate> = {},
): CanonicalReleaseCandidate {
  return {
    provider: "MANGA_UPDATES",
    externalId,
    chapterLabel,
    volumeLabel: null,
    releasedOn: null,
    groups: [],
    ...overrides,
  };
}

test("integer and decimal chapters are sorted numerically", () => {
  const resolution = new ChapterResolver().resolve(seriesId, [
    release("1", "10"),
    release("2", "2"),
    release("3", "11"),
    release("4", "10.5"),
    release("5", "1"),
  ]);

  assert.deepEqual(
    resolution.chapters.map(({ chapter }) => chapter.numberLabel),
    ["1", "2", "10", "10.5", "11"],
  );
});

test("multiple group releases resolve to one chapter with the earliest date", () => {
  const resolution = new ChapterResolver().resolve(seriesId, [
    release("101", "12", {
      releasedOn: "2026-08-20",
      groups: [{ name: "Group A" }],
    }),
    release("102", "12", {
      releasedOn: "2026-08-18",
      groups: [{ name: "Group B" }],
    }),
    release("103", "12", {
      releasedOn: "2026-08-19",
      groups: [{ name: "Group C" }],
    }),
  ]);

  assert.equal(resolution.chapters.length, 1);
  assert.equal(resolution.chapters[0]?.releases.length, 3);
  assert.equal(
    resolution.chapters[0]?.chapter.publishedAt?.toISOString(),
    "2026-08-18T00:00:00.000Z",
  );
});

test("source labels with equal numeric values remain distinct identities", () => {
  const resolution = new ChapterResolver().resolve(seriesId, [
    release("1", "12.10"),
    release("2", "12.1"),
    release("3", "0012.5"),
  ]);

  assert.deepEqual(
    resolution.chapters.map(({ chapter }) => ({
      label: chapter.numberLabel,
      sort: chapter.number,
    })),
    [
      { label: "12.1", sort: "12.1" },
      { label: "12.10", sort: "12.10" },
      { label: "12.5", sort: "12.5" },
    ],
  );
});

test("exact provider duplicates are removed before chapter grouping", () => {
  const candidate = release("101", "7");
  const resolution = new ChapterResolver().resolve(seriesId, [
    candidate,
    candidate,
  ]);

  assert.equal(resolution.receivedReleaseCount, 2);
  assert.equal(resolution.resolvedReleaseCount, 1);
  assert.equal(resolution.duplicateReleaseCount, 1);
  assert.equal(resolution.chapters[0]?.releases.length, 1);
});

test("unsupported chapter labels and invalid volumes remain diagnosable", () => {
  const resolution = new ChapterResolver().resolve(seriesId, [
    release("1", "Special"),
    release("2", ""),
    release("3", "2", { volumeLabel: "Volume 1" }),
    release("4", "0.5"),
  ]);

  assert.deepEqual(
    resolution.unresolved.map(({ reason }) => reason),
    ["UNSUPPORTED_CHAPTER_LABEL", "MISSING_CHAPTER", "INVALID_VOLUME"],
  );
  assert.equal(resolution.chapters[0]?.chapter.numberLabel, "0.5");
  assert.ok(
    resolution.chapters.every(({ chapter }) =>
      /^\d+(?:\.\d+)?$/.test(chapter.number),
    ),
  );
});

test("explicit volumes remain distinct while zero means unspecified", () => {
  const resolution = new ChapterResolver().resolve(seriesId, [
    release("1", "1", { volumeLabel: "1.00" }),
    release("2", "1", { volumeLabel: "2" }),
    release("3", "2", { volumeLabel: "0" }),
  ]);

  assert.deepEqual(
    resolution.chapters.map(({ chapter }) => ({
      chapter: chapter.numberLabel,
      volume: chapter.volume,
    })),
    [
      { chapter: "1", volume: "1" },
      { chapter: "1", volume: "2" },
      { chapter: "2", volume: null },
    ],
  );
});

test("a duplicated external id with conflicting mappings is not guessed", () => {
  const resolution = new ChapterResolver().resolve(seriesId, [
    release("same", "20"),
    release("same", "21"),
  ]);

  assert.equal(resolution.chapters.length, 0);
  assert.deepEqual(
    resolution.unresolved.map(({ reason }) => reason),
    ["DUPLICATE_EXTERNAL_ID_CONFLICT", "DUPLICATE_EXTERNAL_ID_CONFLICT"],
  );
});
