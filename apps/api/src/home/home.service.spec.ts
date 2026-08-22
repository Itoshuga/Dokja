import type { HomeDashboardRecord } from "@dokja/database";

import type { HomePersistence } from "./home.contracts";
import { HomeService } from "./home.service";

const USER_ID = "00000000-0000-4000-8000-0000000000a1";

const dashboard: HomeDashboardRecord = {
  libraryCount: 1,
  continueReading: [],
  newChapters: [],
  upToDate: [],
  recentlyRead: [],
  planned: [],
};

describe("HomeService", () => {
  it("returns the bounded personal dashboard from persistence", async () => {
    const persistence: HomePersistence = {
      getDashboard: jest.fn().mockResolvedValue(dashboard),
    };
    const service = new HomeService(persistence);

    await expect(service.getHome(USER_ID)).resolves.toEqual({
      data: dashboard,
    });
    expect(persistence.getDashboard).toHaveBeenCalledWith(USER_ID);
  });
});
