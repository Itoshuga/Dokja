import type { Provider, ResolvedChapter } from "@dokja/domain";
import { and, eq, isNull } from "drizzle-orm";

import type { Database } from "../client.js";
import {
  chapters as chaptersTable,
  releases,
  series,
  seriesSources,
} from "../schema/catalog.js";

export type SeriesSourceLookup = Readonly<{
  seriesId: string;
  externalId: string | null;
}>;

export type ChapterSyncPersistenceResult = Readonly<{
  chaptersCreated: number;
  chaptersExisting: number;
  releasesCreated: number;
  releasesExisting: number;
}>;

export type SuccessfulChapterSyncMetadata = Readonly<{
  syncedAt: Date;
  nextSyncAt: Date;
}>;

function chapterIdentity(chapter: ResolvedChapter["chapter"]) {
  return and(
    eq(chaptersTable.seriesId, chapter.seriesId),
    eq(chaptersTable.numberLabel, chapter.numberLabel),
    chapter.volume === null || chapter.volume === undefined
      ? isNull(chaptersTable.volume)
      : eq(chaptersTable.volume, chapter.volume),
    eq(chaptersTable.variant, chapter.variant ?? "main"),
  );
}

export class ChapterRepository {
  constructor(private readonly db: Database) {}

  async findSeriesSource(
    seriesId: string,
    provider: Provider,
  ): Promise<SeriesSourceLookup | null> {
    const [record] = await this.db
      .select({
        externalId: seriesSources.externalId,
        seriesId: series.id,
      })
      .from(series)
      .leftJoin(
        seriesSources,
        and(
          eq(seriesSources.seriesId, series.id),
          eq(seriesSources.provider, provider),
        ),
      )
      .where(eq(series.id, seriesId))
      .limit(1);

    return record ?? null;
  }

  async syncResolvedChapters(
    seriesId: string,
    provider: Provider,
    resolvedChapters: readonly ResolvedChapter[],
    metadata: SuccessfulChapterSyncMetadata,
  ): Promise<ChapterSyncPersistenceResult> {
    const { nextSyncAt, syncedAt } = metadata;
    return this.db.transaction(async (transaction) => {
      let chaptersCreated = 0;
      let chaptersExisting = 0;
      let releasesCreated = 0;
      let releasesExisting = 0;

      for (const resolved of resolvedChapters) {
        if (resolved.chapter.seriesId !== seriesId) {
          throw new Error(
            "Le chapitre résolu n'appartient pas à la série synchronisée.",
          );
        }

        const [insertedChapter] = await transaction
          .insert(chaptersTable)
          .values({
            number: resolved.chapter.number,
            numberLabel: resolved.chapter.numberLabel,
            publishedAt: resolved.chapter.publishedAt ?? null,
            seriesId,
            title: resolved.chapter.title ?? null,
            variant: resolved.chapter.variant ?? "main",
            volume: resolved.chapter.volume ?? null,
          })
          .onConflictDoNothing()
          .returning();

        let chapter = insertedChapter;
        if (chapter) {
          chaptersCreated += 1;
        } else {
          chaptersExisting += 1;
          [chapter] = await transaction
            .select()
            .from(chaptersTable)
            .where(chapterIdentity(resolved.chapter))
            .limit(1);
        }

        if (!chapter) {
          throw new Error(
            "La contrainte Chapter a rejeté l'insertion sans ligne canonique correspondante.",
          );
        }

        const candidatePublishedAt = resolved.chapter.publishedAt ?? null;
        if (
          !insertedChapter &&
          candidatePublishedAt &&
          (!chapter.publishedAt || candidatePublishedAt < chapter.publishedAt)
        ) {
          await transaction
            .update(chaptersTable)
            .set({ publishedAt: candidatePublishedAt, updatedAt: syncedAt })
            .where(eq(chaptersTable.id, chapter.id));
        }

        for (const release of resolved.releases) {
          const [insertedRelease] = await transaction
            .insert(releases)
            .values({
              chapterId: chapter.id,
              externalId: release.externalId,
              groups: release.groups,
              provider: release.provider,
              releasedOn: release.releasedOn ?? null,
            })
            .onConflictDoNothing({
              target: [releases.provider, releases.externalId],
            })
            .returning({ id: releases.id });

          if (insertedRelease) releasesCreated += 1;
          else releasesExisting += 1;
        }
      }

      await transaction
        .update(seriesSources)
        .set({
          consecutiveSyncFailures: 0,
          lastSyncAttemptAt: syncedAt,
          lastSyncError: null,
          lastSyncStatus: "SUCCESS",
          lastSyncedAt: syncedAt,
          nextSyncAt,
          updatedAt: syncedAt,
        })
        .where(
          and(
            eq(seriesSources.seriesId, seriesId),
            eq(seriesSources.provider, provider),
          ),
        );

      return {
        chaptersCreated,
        chaptersExisting,
        releasesCreated,
        releasesExisting,
      };
    });
  }
}
