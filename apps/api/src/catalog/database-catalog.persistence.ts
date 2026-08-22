import {
  CatalogPersistenceUnavailableError,
  DatabaseChapterSyncPersistence,
} from "@dokja/application";
import type {
  ChapterSyncPersistence,
  SuccessfulSyncMetadata,
} from "@dokja/application";
import { createDatabase, SeriesRepository } from "@dokja/database";
import type { SeriesImportResult } from "@dokja/database";
import type {
  CanonicalSeriesImport,
  Provider,
  ResolvedChapter,
} from "@dokja/domain";
import { Inject, Injectable } from "@nestjs/common";
import type { OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { ApiEnvironment } from "../config/env";
import type {
  CatalogImportResult,
  CatalogPersistence,
} from "./catalog.contracts";

@Injectable()
export class DatabaseCatalogPersistence
  implements CatalogPersistence, ChapterSyncPersistence, OnModuleDestroy
{
  private readonly connection?: ReturnType<typeof createDatabase>;
  private readonly repository?: SeriesRepository;
  private readonly chapterPersistence?: DatabaseChapterSyncPersistence;

  constructor(
    @Inject(ConfigService) config: ConfigService<ApiEnvironment, true>,
  ) {
    const databaseUrl = config.get("DATABASE_URL", { infer: true });

    if (databaseUrl) {
      this.connection = createDatabase(databaseUrl);
      this.repository = new SeriesRepository(this.connection.db);
      this.chapterPersistence = new DatabaseChapterSyncPersistence(
        this.connection.db,
      );
    }
  }

  async listLandingCovers(limit: number) {
    if (!this.repository) throw new CatalogPersistenceUnavailableError();
    try {
      return await this.repository.listLandingCovers(limit);
    } catch (error) {
      throw new CatalogPersistenceUnavailableError(
        "Le catalogue local est momentanément indisponible.",
        { cause: error },
      );
    }
  }

  async loadSeriesSource(seriesId: string, provider: Provider) {
    if (!this.chapterPersistence) {
      throw new CatalogPersistenceUnavailableError();
    }
    return this.chapterPersistence.loadSeriesSource(seriesId, provider);
  }

  async persistResolvedChapters(
    seriesId: string,
    provider: Provider,
    chapters: readonly ResolvedChapter[],
    metadata: SuccessfulSyncMetadata,
  ) {
    if (!this.chapterPersistence) {
      throw new CatalogPersistenceUnavailableError();
    }
    return this.chapterPersistence.persistResolvedChapters(
      seriesId,
      provider,
      chapters,
      metadata,
    );
  }

  async importCanonicalSeries(
    input: CanonicalSeriesImport,
  ): Promise<CatalogImportResult> {
    if (!this.repository) throw new CatalogPersistenceUnavailableError();

    let result: SeriesImportResult;
    try {
      result = await this.repository.importCanonicalSeries(input);
    } catch (error) {
      throw new CatalogPersistenceUnavailableError(
        "La base catalogue est indisponible ou ses migrations ne sont pas appliquées.",
        { cause: error },
      );
    }

    return {
      created: result.created,
      series: {
        id: result.series.id,
        slug: result.series.slug,
        title: result.series.title,
        type: result.series.type,
        status: result.series.status,
      },
      source: {
        provider: result.source.provider,
        externalId: result.source.externalId,
      },
    };
  }

  async onModuleDestroy(): Promise<void> {
    await this.connection?.close();
  }
}
