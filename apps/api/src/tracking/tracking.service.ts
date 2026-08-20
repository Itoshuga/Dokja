import { Inject, Injectable, NotFoundException } from "@nestjs/common";

import { TRACKING_PERSISTENCE } from "./tracking.contracts";
import type { TrackingPersistence } from "./tracking.contracts";
import { CatalogRefreshService } from "../catalog/catalog-refresh.service";

@Injectable()
export class TrackingService {
  constructor(
    @Inject(TRACKING_PERSISTENCE)
    private readonly persistence: TrackingPersistence,
    @Inject(CatalogRefreshService)
    private readonly refresh?: CatalogRefreshService,
  ) {}

  async getSeries(
    slug: string,
    userId: string | null,
    page: number,
    limit: number,
  ) {
    const record = await this.persistence.findSeriesBySlug(
      slug,
      userId,
      page,
      limit,
    );
    if (!record) {
      throw new NotFoundException({
        code: "SERIES_NOT_FOUND",
        message: "Cette série est introuvable.",
      });
    }
    if (record.refreshDue) this.refresh?.requestInBackground(record.series.id);
    return {
      data: {
        series: record.series,
        inLibrary: record.inLibrary,
        progress: record.progress,
        chapters: record.chapters,
        pagination: record.pagination,
      },
    };
  }

  async getLibrary(userId: string) {
    return { data: await this.persistence.listLibrary(userId) };
  }

  async addToLibrary(userId: string, seriesId: string) {
    const entry = await this.persistence.addToLibrary(userId, seriesId);
    if (!entry) {
      throw new NotFoundException({
        code: "SERIES_NOT_FOUND",
        message: "Cette série est introuvable.",
      });
    }
    return { data: { seriesId, inLibrary: true } };
  }

  async removeFromLibrary(userId: string, seriesId: string) {
    await this.persistence.removeFromLibrary(userId, seriesId);
    return { data: { seriesId, inLibrary: false, progressPreserved: true } };
  }

  async setChapterRead(userId: string, chapterId: string, read: boolean) {
    const seriesId = await this.persistence.setChapterRead(
      userId,
      chapterId,
      read,
    );
    if (!seriesId) {
      throw new NotFoundException({
        code: "CHAPTER_NOT_FOUND",
        message: "Ce chapitre est introuvable.",
      });
    }
    return {
      data: {
        chapterId,
        read,
        inLibrary: read ? true : undefined,
        progress: await this.persistence.getProgress(userId, seriesId),
      },
    };
  }

  async readThrough(userId: string, seriesId: string, chapterId: string) {
    const result = await this.persistence.readThrough(
      userId,
      seriesId,
      chapterId,
    );
    if (!result) {
      throw new NotFoundException({
        code: "CHAPTER_NOT_IN_SERIES",
        message: "Ce chapitre n’appartient pas à cette série.",
      });
    }
    return {
      data: {
        seriesId,
        chapterId,
        markedThrough: result.markedThrough,
        inLibrary: true,
        progress: await this.persistence.getProgress(userId, seriesId),
      },
    };
  }
}
