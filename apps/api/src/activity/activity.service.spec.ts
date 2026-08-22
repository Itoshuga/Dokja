import type { ActivityPersistence } from "./activity.contracts";
import { ActivityService } from "./activity.service";

const USER_ID = "00000000-0000-4000-8000-0000000000a1";

describe("ActivityService", () => {
  it("maps public query values to a bounded personal repository request", async () => {
    const persistence: ActivityPersistence = {
      list: jest.fn().mockResolvedValue({ items: [], nextCursor: null }),
    };
    const service = new ActivityService(persistence);

    await expect(
      service.list(USER_ID, {
        scope: "following",
        type: "MANHWA",
        cursor: "cursor",
        limit: 15,
      }),
    ).resolves.toEqual({ data: { items: [], nextCursor: null } });
    expect(persistence.list).toHaveBeenCalledWith({
      scope: "FOLLOWING",
      type: "MANHWA",
      cursor: "cursor",
      limit: 15,
      userId: USER_ID,
    });
  });

  it("keeps All catalog-only while retaining authenticated ownership", async () => {
    const persistence: ActivityPersistence = {
      list: jest.fn().mockResolvedValue({ items: [], nextCursor: null }),
    };
    const service = new ActivityService(persistence);

    await service.list(USER_ID, { scope: "all", limit: 20 });
    expect(persistence.list).toHaveBeenCalledWith({
      scope: "ALL",
      type: null,
      cursor: null,
      limit: 20,
      userId: USER_ID,
    });
  });
});
