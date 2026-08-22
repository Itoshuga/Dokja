import { createDatabase, TrackingRepository } from "@dokja/database";
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import type { ApiEnvironment } from "../config/env";
import type { TrackingPersistence } from "./tracking.contracts";

@Injectable()
export class DatabaseTrackingPersistence
  implements TrackingPersistence, OnModuleDestroy
{
  private readonly connection?: ReturnType<typeof createDatabase>;
  private readonly repository?: TrackingRepository;

  constructor(
    @Inject(ConfigService) config: ConfigService<ApiEnvironment, true>,
  ) {
    const databaseUrl = config.get("DATABASE_URL", { infer: true });
    if (databaseUrl) {
      this.connection = createDatabase(databaseUrl);
      this.repository = new TrackingRepository(this.connection.db);
    }
  }

  private get ready() {
    if (!this.repository) {
      throw new ServiceUnavailableException({
        code: "DATABASE_UNAVAILABLE",
        message: "La base de données n’est pas configurée.",
      });
    }
    return this.repository;
  }

  private async execute<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException(
        {
          code: "DATABASE_UNAVAILABLE",
          message:
            "La base de données est indisponible ou ses migrations ne sont pas appliquées.",
        },
        { cause: error },
      );
    }
  }

  findSeriesBySlug(
    ...args: Parameters<TrackingRepository["findSeriesBySlug"]>
  ) {
    return this.execute(() => this.ready.findSeriesBySlug(...args));
  }

  listLibrary(...args: Parameters<TrackingRepository["listLibrary"]>) {
    return this.execute(() => this.ready.listLibrary(...args));
  }

  addToLibrary(...args: Parameters<TrackingRepository["addToLibrary"]>) {
    return this.execute(() => this.ready.addToLibrary(...args));
  }

  updateLibraryStatus(
    ...args: Parameters<TrackingRepository["updateLibraryStatus"]>
  ) {
    return this.execute(() => this.ready.updateLibraryStatus(...args));
  }

  removeFromLibrary(
    ...args: Parameters<TrackingRepository["removeFromLibrary"]>
  ) {
    return this.execute(() => this.ready.removeFromLibrary(...args));
  }

  setNewChapterNotifications(
    ...args: Parameters<TrackingRepository["setNewChapterNotifications"]>
  ) {
    return this.execute(() => this.ready.setNewChapterNotifications(...args));
  }

  setChapterRead(...args: Parameters<TrackingRepository["setChapterRead"]>) {
    return this.execute(() => this.ready.setChapterRead(...args));
  }

  readThrough(...args: Parameters<TrackingRepository["readThrough"]>) {
    return this.execute(() => this.ready.readThrough(...args));
  }

  getProgress(...args: Parameters<TrackingRepository["getProgress"]>) {
    return this.execute(() => this.ready.getProgress(...args));
  }

  searchChapters(...args: Parameters<TrackingRepository["searchChapters"]>) {
    return this.execute(() => this.ready.searchChapters(...args));
  }

  setInitialProgress(
    ...args: Parameters<TrackingRepository["setInitialProgress"]>
  ) {
    return this.execute(() => this.ready.setInitialProgress(...args));
  }

  async onModuleDestroy() {
    await this.connection?.close();
  }
}
