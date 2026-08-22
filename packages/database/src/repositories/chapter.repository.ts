import { createHash, randomUUID } from "node:crypto";
import {
  effectiveActivityDate,
  type Provider,
  type ResolvedChapter,
} from "@dokja/domain";
import { and, eq, isNull } from "drizzle-orm";

import type { Database } from "../client.js";
import {
  chapters as chaptersTable,
  releases,
  series,
  seriesSources,
} from "../schema/catalog.js";
import { chapterDiscoveries } from "../schema/activity.js";
import { outboxEvents } from "../schema/notifications.js";

export type SeriesSourceLookup = Readonly<{
  seriesId: string;
  externalId: string | null;
}>;

export type ChapterSyncPersistenceResult = Readonly<{
  chaptersCreated: number;
  chaptersExisting: number;
  createdChapterIds: readonly string[];
  discoveryEventId: string | null;
  releasesCreated: number;
  releasesExisting: number;
  syncMode: "INITIAL_BACKFILL" | "INCREMENTAL_SYNC";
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
      const [source] = await transaction
        .select({ lastSyncedAt: seriesSources.lastSyncedAt })
        .from(seriesSources)
        .where(
          and(
            eq(seriesSources.seriesId, seriesId),
            eq(seriesSources.provider, provider),
          ),
        )
        .for("update");
      if (!source) {
        throw new Error("La source de synchronisation n'existe plus.");
      }

      const syncMode = source.lastSyncedAt
        ? ("INCREMENTAL_SYNC" as const)
        : ("INITIAL_BACKFILL" as const);
      let chaptersCreated = 0;
      let chaptersExisting = 0;
      const createdChapterIds: string[] = [];
      const createdChapters: Array<{
        id: string;
        publishedAt: Date | null;
      }> = [];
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
          createdChapterIds.push(chapter.id);
          createdChapters.push({
            id: chapter.id,
            publishedAt: chapter.publishedAt,
          });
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
          await transaction
            .update(chapterDiscoveries)
            .set({
              activityAt: candidatePublishedAt,
              dateSource: "PUBLISHED",
            })
            .where(eq(chapterDiscoveries.chapterId, chapter.id));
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

      let discoveryEventId: string | null = null;
      if (syncMode === "INCREMENTAL_SYNC" && createdChapterIds.length > 0) {
        const identity = createHash("sha256")
          .update([...createdChapterIds].sort().join(":"))
          .digest("hex");
        const idempotencyKey = `chapter-discovered:${seriesId}:${identity}`;
        const proposedEventId = randomUUID();
        const [event] = await transaction
          .insert(outboxEvents)
          .values({
            aggregateId: seriesId,
            createdAt: syncedAt,
            id: proposedEventId,
            idempotencyKey,
            payload: { chapterIds: createdChapterIds },
            type: "CHAPTERS_DISCOVERED",
          })
          .onConflictDoNothing({ target: outboxEvents.idempotencyKey })
          .returning({ id: outboxEvents.id });

        if (event) {
          discoveryEventId = event.id;
        } else {
          const [existingEvent] = await transaction
            .select({ id: outboxEvents.id })
            .from(outboxEvents)
            .where(eq(outboxEvents.idempotencyKey, idempotencyKey))
            .limit(1);
          discoveryEventId = existingEvent?.id ?? null;
        }

        if (!discoveryEventId) {
          throw new Error(
            "L'événement de découverte n'a pas pu être créé ou retrouvé.",
          );
        }
        const batchId = discoveryEventId;

        await transaction.insert(chapterDiscoveries).values(
          createdChapters.map((chapter) => ({
            ...effectiveActivityDate(chapter.publishedAt, syncedAt),
            batchId,
            chapterId: chapter.id,
            discoveredAt: syncedAt,
            seriesId,
          })),
        );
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
        createdChapterIds,
        discoveryEventId,
        releasesCreated,
        releasesExisting,
        syncMode,
      };
    });
  }
}
