import { ChapterRepository, SyncScheduleRepository } from "@dokja/database";
import type { Database } from "@dokja/database";
import type { Provider, ResolvedChapter } from "@dokja/domain";

import type {
  ChapterSyncPersistence,
  SuccessfulSyncMetadata,
} from "./contracts.js";
import {
  CatalogPersistenceUnavailableError,
  CatalogSeriesNotFoundError,
  CatalogSeriesSourceMissingError,
} from "./errors.js";

export class DatabaseChapterSyncPersistence implements ChapterSyncPersistence {
  private readonly chapterRepository: ChapterRepository;
  private readonly scheduleRepository: SyncScheduleRepository;

  constructor(db: Database) {
    this.chapterRepository = new ChapterRepository(db);
    this.scheduleRepository = new SyncScheduleRepository(db);
  }

  async loadSeriesSource(seriesId: string, provider: Provider) {
    try {
      const [lookup, followerCount] = await Promise.all([
        this.chapterRepository.findSeriesSource(seriesId, provider),
        this.scheduleRepository.countFollowers(seriesId),
      ]);

      if (!lookup) throw new CatalogSeriesNotFoundError(seriesId);
      if (!lookup.externalId) {
        throw new CatalogSeriesSourceMissingError(seriesId, provider);
      }

      return {
        seriesId,
        provider,
        externalId: lookup.externalId,
        followerCount,
      };
    } catch (error) {
      if (
        error instanceof CatalogSeriesNotFoundError ||
        error instanceof CatalogSeriesSourceMissingError
      ) {
        throw error;
      }
      throw new CatalogPersistenceUnavailableError(
        "La base catalogue est indisponible ou ses migrations ne sont pas appliquées.",
        { cause: error },
      );
    }
  }

  async persistResolvedChapters(
    seriesId: string,
    provider: Provider,
    chapters: readonly ResolvedChapter[],
    metadata: SuccessfulSyncMetadata,
  ) {
    try {
      return await this.chapterRepository.syncResolvedChapters(
        seriesId,
        provider,
        chapters,
        metadata,
      );
    } catch (error) {
      throw new CatalogPersistenceUnavailableError(
        "La synchronisation des chapitres n'a pas pu être persistée.",
        { cause: error },
      );
    }
  }
}
