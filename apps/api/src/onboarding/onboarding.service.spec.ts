import type { OnboardingPersistence } from "./onboarding.contracts";
import { OnboardingService } from "./onboarding.service";

const USER_ID = "00000000-0000-4000-8000-0000000000a1";

describe("OnboardingService", () => {
  it("returns the explicit onboarding state", async () => {
    const persistence: OnboardingPersistence = {
      getStatus: jest
        .fn()
        .mockResolvedValue({ completed: false, completedAt: null }),
      complete: jest.fn(),
    };
    const service = new OnboardingService(persistence);

    await expect(service.getStatus(USER_ID)).resolves.toEqual({
      data: { completed: false, completedAt: null },
    });
  });

  it("keeps completion idempotent and owned by the session user", async () => {
    const completedAt = new Date("2026-08-22T00:00:00Z");
    const persistence: OnboardingPersistence = {
      getStatus: jest.fn(),
      complete: jest.fn().mockResolvedValue({ completed: true, completedAt }),
    };
    const service = new OnboardingService(persistence);

    await service.complete(USER_ID);
    await expect(service.complete(USER_ID)).resolves.toEqual({
      data: { completed: true, completedAt },
    });
    expect(persistence.complete).toHaveBeenNthCalledWith(1, USER_ID);
    expect(persistence.complete).toHaveBeenNthCalledWith(2, USER_ID);
  });
});
