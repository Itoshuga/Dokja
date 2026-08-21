import type {
  LibraryItemRecord,
  LibraryListOptions,
  LibraryPageRecord,
  ProgressSnapshot,
} from "@dokja/database";
import type { LibraryStatus } from "@dokja/domain";

import type { TrackingPersistence } from "./tracking.contracts";
import { TrackingService } from "./tracking.service";

const SERIES_ID = "00000000-0000-4000-8000-000000000010";
const OTHER_SERIES_ID = "00000000-0000-4000-8000-000000000020";
const USER_A = "00000000-0000-4000-8000-0000000000a1";
const USER_B = "00000000-0000-4000-8000-0000000000b2";
const chapterIds = ["1", "2", "2.5", "3", "4"].map((number, index) => ({
  id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  number,
  seriesId: SERIES_ID,
}));

class MemoryTrackingPersistence implements TrackingPersistence {
  readonly library = new Set<string>();
  readonly statuses = new Map<string, LibraryStatus>();
  readonly progress = new Map<string, Date>();
  readonly notificationPreferences = new Map<string, boolean>();

  async findSeriesBySlug() {
    await Promise.resolve();
    return null;
  }

  async listLibrary(
    userId: string,
    options: LibraryListOptions,
  ): Promise<LibraryPageRecord> {
    const key = `${userId}:${SERIES_ID}`;
    const status = this.statuses.get(key) ?? "PLANNED";
    const included =
      this.library.has(key) &&
      (!options.status || options.status === status) &&
      (!options.query || "Test Series".toLowerCase().includes(options.query));
    const counts = {
      ALL: this.library.has(key) ? 1 : 0,
      READING: status === "READING" && this.library.has(key) ? 1 : 0,
      PLANNED: status === "PLANNED" && this.library.has(key) ? 1 : 0,
      PAUSED: status === "PAUSED" && this.library.has(key) ? 1 : 0,
      COMPLETED: status === "COMPLETED" && this.library.has(key) ? 1 : 0,
      DROPPED: status === "DROPPED" && this.library.has(key) ? 1 : 0,
    };
    if (!included) {
      return {
        items: [],
        continueReading: [],
        counts,
        pagination: {
          page: options.page,
          perPage: options.perPage,
          totalItems: 0,
          totalPages: 0,
        },
      };
    }
    const progress = await this.getProgress(userId, SERIES_ID);
    const item: LibraryItemRecord = {
      entryId: "00000000-0000-4000-8000-000000000100",
      status,
      notifyNewChapters:
        this.notificationPreferences.get(key) ?? status === "READING",
      addedAt: new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date("2026-01-01T00:00:00Z"),
      lastReadAt: null,
      latestChapterAt: new Date("2026-01-01T00:00:00Z"),
      series: {
        id: SERIES_ID,
        slug: "test-series",
        title: "Test Series",
        type: "MANGA",
        status: "ONGOING",
        coverUrl: null,
      },
      progress,
      remaining: progress.total - progress.read,
      isUpToDate: progress.total > 0 && progress.read === progress.total,
    };
    return {
      items: [item],
      continueReading:
        status === "READING" && progress.nextChapter ? [item] : [],
      counts,
      pagination: {
        page: options.page,
        perPage: options.perPage,
        totalItems: 1,
        totalPages: 1,
      },
    };
  }

  async addToLibrary(
    userId: string,
    seriesId: string,
    status: LibraryStatus = "PLANNED",
  ) {
    await Promise.resolve();
    if (seriesId !== SERIES_ID) return null;
    const key = `${userId}:${seriesId}`;
    this.library.add(key);
    if (!this.statuses.has(key)) this.statuses.set(key, status);
    const current = this.statuses.get(key)!;
    return {
      status: current,
      notifyNewChapters:
        this.notificationPreferences.get(key) ?? current === "READING",
    };
  }

  async updateLibraryStatus(
    userId: string,
    seriesId: string,
    status: LibraryStatus,
  ) {
    await Promise.resolve();
    const key = `${userId}:${seriesId}`;
    if (!this.library.has(key)) return null;
    this.statuses.set(key, status);
    this.notificationPreferences.set(key, status === "READING");
    return { status, notifyNewChapters: status === "READING" };
  }

  async removeFromLibrary(userId: string, seriesId: string) {
    await Promise.resolve();
    return this.library.delete(`${userId}:${seriesId}`);
  }

  async setNewChapterNotifications(
    userId: string,
    seriesId: string,
    enabled: boolean,
  ) {
    await Promise.resolve();
    const key = `${userId}:${seriesId}`;
    if (!this.library.has(key)) return null;
    this.notificationPreferences.set(key, enabled);
    return { notifyNewChapters: enabled };
  }

  async setChapterRead(userId: string, chapterId: string, read: boolean) {
    await Promise.resolve();
    const chapter = chapterIds.find((item) => item.id === chapterId);
    if (!chapter) return null;
    const key = `${userId}:${chapterId}`;
    if (read) {
      const libraryKey = `${userId}:${chapter.seriesId}`;
      this.library.add(libraryKey);
      if (
        !this.statuses.has(libraryKey) ||
        this.statuses.get(libraryKey) === "PLANNED"
      ) {
        this.statuses.set(libraryKey, "READING");
      }
      if (!this.progress.has(key)) this.progress.set(key, new Date());
    } else {
      this.progress.delete(key);
    }
    return {
      seriesId: chapter.seriesId,
      status: this.statuses.get(`${userId}:${chapter.seriesId}`) ?? null,
    };
  }

  async readThrough(userId: string, seriesId: string, chapterId: string) {
    await Promise.resolve();
    if (seriesId !== SERIES_ID) return null;
    const index = chapterIds.findIndex((chapter) => chapter.id === chapterId);
    if (index < 0) return null;
    const libraryKey = `${userId}:${seriesId}`;
    this.library.add(libraryKey);
    if (
      !this.statuses.has(libraryKey) ||
      this.statuses.get(libraryKey) === "PLANNED"
    ) {
      this.statuses.set(libraryKey, "READING");
    }
    chapterIds.slice(0, index + 1).forEach((chapter) => {
      const key = `${userId}:${chapter.id}`;
      if (!this.progress.has(key)) this.progress.set(key, new Date());
    });
    return {
      markedThrough: index + 1,
      status: this.statuses.get(libraryKey) ?? null,
    };
  }

  async getProgress(
    userId: string,
    seriesId: string,
  ): Promise<ProgressSnapshot> {
    await Promise.resolve();
    const ordered = chapterIds.filter(
      (chapter) => chapter.seriesId === seriesId,
    );
    const read = ordered.filter((chapter) =>
      this.progress.has(`${userId}:${chapter.id}`),
    ).length;
    const next = ordered.find(
      (chapter) => !this.progress.has(`${userId}:${chapter.id}`),
    );
    return {
      read,
      total: ordered.length,
      percentage: ordered.length === 0 ? 0 : (read / ordered.length) * 100,
      nextChapter: next ? { id: next.id, numberLabel: next.number } : null,
    };
  }
}

describe("TrackingService", () => {
  let persistence: MemoryTrackingPersistence;
  let service: TrackingService;

  beforeEach(() => {
    persistence = new MemoryTrackingPersistence();
    service = new TrackingService(persistence);
  });

  it("adds a series idempotently with the connected user identity", async () => {
    await expect(service.addToLibrary(USER_A, SERIES_ID)).resolves.toEqual({
      data: {
        seriesId: SERIES_ID,
        inLibrary: true,
        status: "PLANNED",
        notifyNewChapters: false,
      },
    });
    await service.addToLibrary(USER_A, SERIES_ID);
    expect(persistence.library).toEqual(new Set([`${USER_A}:${SERIES_ID}`]));
  });

  it.each([
    ["PLANNED", "READING"],
    ["READING", "PAUSED"],
    ["PAUSED", "READING"],
    ["READING", "COMPLETED"],
    ["COMPLETED", "DROPPED"],
  ] as const)(
    "changes status %s → %s and applies its notification default",
    async (from, to) => {
      await service.addToLibrary(USER_A, SERIES_ID, from);
      await expect(
        service.updateLibraryStatus(USER_A, SERIES_ID, to),
      ).resolves.toMatchObject({
        data: {
          status: to,
          notifyNewChapters: to === "READING",
        },
      });
    },
  );

  it("promotes Planned on the first read but preserves Paused", async () => {
    await service.addToLibrary(USER_A, SERIES_ID);
    await expect(
      service.setChapterRead(USER_A, chapterIds[0]!.id, true),
    ).resolves.toMatchObject({ data: { libraryStatus: "READING" } });

    await service.updateLibraryStatus(USER_A, SERIES_ID, "PAUSED");
    await expect(
      service.setChapterRead(USER_A, chapterIds[1]!.id, true),
    ).resolves.toMatchObject({ data: { libraryStatus: "PAUSED" } });
  });

  it("keeps chapter progress intact across status changes", async () => {
    await service.setChapterRead(USER_A, chapterIds[0]!.id, true);
    await service.updateLibraryStatus(USER_A, SERIES_ID, "PAUSED");
    await service.updateLibraryStatus(USER_A, SERIES_ID, "DROPPED");
    expect((await persistence.getProgress(USER_A, SERIES_ID)).read).toBe(1);
  });

  it("removes a library entry without deleting chapter progress", async () => {
    await service.setChapterRead(USER_A, chapterIds[0]!.id, true);
    await service.removeFromLibrary(USER_A, SERIES_ID);
    expect(persistence.library.has(`${USER_A}:${SERIES_ID}`)).toBe(false);
    expect((await persistence.getProgress(USER_A, SERIES_ID)).read).toBe(1);
  });

  it("updates new chapter notifications only for an existing library entry", async () => {
    await expect(
      service.setNewChapterNotifications(USER_A, SERIES_ID, false),
    ).rejects.toMatchObject({ status: 404 });
    await service.addToLibrary(USER_A, SERIES_ID);
    await expect(
      service.setNewChapterNotifications(USER_A, SERIES_ID, false),
    ).resolves.toEqual({
      data: { seriesId: SERIES_ID, notifyNewChapters: false },
    });
  });

  it("marks read/unread idempotently and preserves the first read_at", async () => {
    const chapterId = chapterIds[0]!.id;
    await service.setChapterRead(USER_A, chapterId, true);
    const firstReadAt = persistence.progress.get(`${USER_A}:${chapterId}`);
    await service.setChapterRead(USER_A, chapterId, true);
    expect(persistence.progress.get(`${USER_A}:${chapterId}`)).toBe(
      firstReadAt,
    );
    await service.setChapterRead(USER_A, chapterId, false);
    await service.setChapterRead(USER_A, chapterId, false);
    expect(persistence.progress.has(`${USER_A}:${chapterId}`)).toBe(false);
  });

  it("calculates 3/5, 60% and the first hole as the next chapter", async () => {
    for (const chapter of [chapterIds[0]!, chapterIds[1]!, chapterIds[3]!]) {
      await service.setChapterRead(USER_A, chapter.id, true);
    }
    const snapshot = await persistence.getProgress(USER_A, SERIES_ID);
    expect(snapshot).toMatchObject({
      read: 3,
      total: 5,
      percentage: 60,
      nextChapter: { numberLabel: "2.5" },
    });
  });

  it("read-through respects decimal canonical order and series membership", async () => {
    await service.readThrough(USER_A, SERIES_ID, chapterIds[3]!.id);
    expect((await persistence.getProgress(USER_A, SERIES_ID)).read).toBe(4);
    expect(persistence.progress.has(`${USER_A}:${chapterIds[4]!.id}`)).toBe(
      false,
    );
    await expect(
      service.readThrough(USER_A, OTHER_SERIES_ID, chapterIds[3]!.id),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("never exposes user A progress in user B library", async () => {
    await service.setChapterRead(USER_A, chapterIds[0]!.id, true);
    await service.addToLibrary(USER_B, SERIES_ID);
    const userB = await service.getLibrary(USER_B);
    expect(userB.data.items[0]?.progress.read).toBe(0);
    expect(
      (await service.getLibrary(USER_A)).data.items[0]?.progress.read,
    ).toBe(1);
  });
});
