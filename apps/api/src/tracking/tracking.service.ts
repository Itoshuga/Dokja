import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { TRACKING_PERSISTENCE } from "./tracking.contracts";
import type { TrackingPersistence } from "./tracking.contracts";
import type {
  ChapterPickerQuery,
  InitialProgressBody,
  LibraryQuery,
} from "./tracking.schemas";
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
    chapterId: string | null,
  ) {
    const record = await this.persistence.findSeriesBySlug(
      slug,
      userId,
      page,
      limit,
      chapterId,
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
        libraryStatus: record.libraryStatus,
        notifyNewChapters: record.notifyNewChapters,
        progress: record.progress,
        chapters: record.chapters,
        pagination: record.pagination,
      },
    };
  }

  async getLibrary(
    userId: string,
    query: LibraryQuery = {
      q: "",
      sort: "RECENTLY_READ",
      page: 1,
      limit: 24,
    },
  ) {
    return {
      data: await this.persistence.listLibrary(userId, {
        status: query.status ?? null,
        query: query.q,
        sort: query.sort,
        page: query.page,
        perPage: query.limit,
      }),
    };
  }

  async addToLibrary(
    userId: string,
    seriesId: string,
    status:
      "READING" | "PLANNED" | "PAUSED" | "COMPLETED" | "DROPPED" = "PLANNED",
  ) {
    const entry = await this.persistence.addToLibrary(userId, seriesId, status);
    if (!entry) {
      throw new NotFoundException({
        code: "SERIES_NOT_FOUND",
        message: "Cette série est introuvable.",
      });
    }
    return {
      data: {
        seriesId,
        inLibrary: true,
        status: entry.status,
        notifyNewChapters: entry.notifyNewChapters,
      },
    };
  }

  async updateLibraryStatus(
    userId: string,
    seriesId: string,
    status: "READING" | "PLANNED" | "PAUSED" | "COMPLETED" | "DROPPED",
  ) {
    const entry = await this.persistence.updateLibraryStatus(
      userId,
      seriesId,
      status,
    );
    if (!entry) {
      throw new NotFoundException({
        code: "LIBRARY_ENTRY_NOT_FOUND",
        message: "Cette série n’est pas dans votre bibliothèque.",
      });
    }
    return {
      data: {
        seriesId,
        status: entry.status,
        notifyNewChapters: entry.notifyNewChapters,
      },
    };
  }

  async removeFromLibrary(userId: string, seriesId: string) {
    await this.persistence.removeFromLibrary(userId, seriesId);
    return { data: { seriesId, inLibrary: false, progressPreserved: true } };
  }

  async setNewChapterNotifications(
    userId: string,
    seriesId: string,
    enabled: boolean,
  ) {
    const result = await this.persistence.setNewChapterNotifications(
      userId,
      seriesId,
      enabled,
    );
    if (!result) {
      throw new NotFoundException({
        code: "LIBRARY_ENTRY_NOT_FOUND",
        message: "Cette série n’est pas dans votre bibliothèque.",
      });
    }
    return { data: { seriesId, notifyNewChapters: result.notifyNewChapters } };
  }

  async setChapterRead(userId: string, chapterId: string, read: boolean) {
    const result = await this.persistence.setChapterRead(
      userId,
      chapterId,
      read,
    );
    if (!result) {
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
        libraryStatus: result.status,
        progress: await this.persistence.getProgress(userId, result.seriesId),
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
        libraryStatus: result.status,
        progress: await this.persistence.getProgress(userId, seriesId),
      },
    };
  }

  async searchChapters(seriesId: string, query: ChapterPickerQuery) {
    return {
      data: await this.persistence.searchChapters(
        seriesId,
        query.q,
        query.limit,
      ),
    };
  }

  async setInitialProgress(
    userId: string,
    seriesId: string,
    body: InitialProgressBody,
  ) {
    const result = await this.persistence.setInitialProgress(
      userId,
      seriesId,
      body.mode,
      body.mode === "READING" ? body.chapterId : null,
    );
    if (!result) {
      throw new NotFoundException({
        code: "SERIES_NOT_FOUND",
        message: "Cette série est introuvable.",
      });
    }
    if (!result.ready) {
      throw new ConflictException({
        code: "CHAPTERS_NOT_READY",
        message: "Les chapitres de cette série sont encore en préparation.",
      });
    }
    return {
      data: {
        seriesId,
        mode: body.mode,
        markedThrough: result.markedThrough,
        targetChapterId: result.targetChapterId,
        libraryStatus: result.status,
        notifyNewChapters: result.notifyNewChapters,
        progress: await this.persistence.getProgress(userId, seriesId),
      },
    };
  }
}
