import type { LibraryItemRecord, ProgressSnapshot } from "@dokja/database";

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
  readonly progress = new Map<string, Date>();

  async findSeriesBySlug() {
    await Promise.resolve();
    return null;
  }

  async listLibrary(userId: string): Promise<readonly LibraryItemRecord[]> {
    if (!this.library.has(`${userId}:${SERIES_ID}`)) return [];
    const progress = await this.getProgress(userId, SERIES_ID);
    return [
      {
        entryId: "00000000-0000-4000-8000-000000000100",
        status: "READING",
        addedAt: new Date("2026-01-01T00:00:00Z"),
        series: {
          id: SERIES_ID,
          slug: "test-series",
          title: "Test Series",
          type: "MANGA",
          coverUrl: null,
        },
        progress,
      },
    ];
  }

  async addToLibrary(userId: string, seriesId: string) {
    await Promise.resolve();
    if (seriesId !== SERIES_ID) return null;
    this.library.add(`${userId}:${seriesId}`);
    return { userId, seriesId };
  }

  async removeFromLibrary(userId: string, seriesId: string) {
    await Promise.resolve();
    return this.library.delete(`${userId}:${seriesId}`);
  }

  async setChapterRead(userId: string, chapterId: string, read: boolean) {
    await Promise.resolve();
    const chapter = chapterIds.find((item) => item.id === chapterId);
    if (!chapter) return null;
    const key = `${userId}:${chapterId}`;
    if (read) {
      this.library.add(`${userId}:${chapter.seriesId}`);
      if (!this.progress.has(key)) this.progress.set(key, new Date());
    } else {
      this.progress.delete(key);
    }
    return chapter.seriesId;
  }

  async readThrough(userId: string, seriesId: string, chapterId: string) {
    await Promise.resolve();
    if (seriesId !== SERIES_ID) return null;
    const index = chapterIds.findIndex((chapter) => chapter.id === chapterId);
    if (index < 0) return null;
    this.library.add(`${userId}:${seriesId}`);
    chapterIds.slice(0, index + 1).forEach((chapter) => {
      const key = `${userId}:${chapter.id}`;
      if (!this.progress.has(key)) this.progress.set(key, new Date());
    });
    return { markedThrough: index + 1 };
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
    await service.addToLibrary(USER_A, SERIES_ID);
    await service.addToLibrary(USER_A, SERIES_ID);
    expect(persistence.library).toEqual(new Set([`${USER_A}:${SERIES_ID}`]));
  });

  it("removes a library entry without deleting chapter progress", async () => {
    await service.setChapterRead(USER_A, chapterIds[0]!.id, true);
    await service.removeFromLibrary(USER_A, SERIES_ID);
    expect(persistence.library.has(`${USER_A}:${SERIES_ID}`)).toBe(false);
    expect((await persistence.getProgress(USER_A, SERIES_ID)).read).toBe(1);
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
    expect(userB.data[0]?.progress.read).toBe(0);
    expect((await service.getLibrary(USER_A)).data[0]?.progress.read).toBe(1);
  });
});
