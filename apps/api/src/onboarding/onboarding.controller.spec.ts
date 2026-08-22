import type {
  CanActivate,
  ExecutionContext,
  INestApplication,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

import { AuthenticatedGuard } from "../auth/auth.guards";
import { OnboardingController } from "./onboarding.controller";
import { OnboardingService } from "./onboarding.service";

const USER_ID = "00000000-0000-4000-8000-0000000000a1";

class SessionGuard implements CanActivate {
  authorized = true;

  canActivate(context: ExecutionContext) {
    if (!this.authorized) return false;
    context.switchToHttp().getRequest().user = { id: USER_ID };
    return true;
  }
}

describe("OnboardingController", () => {
  let app: INestApplication;
  const guard = new SessionGuard();
  const onboarding = { getStatus: jest.fn(), complete: jest.fn() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [OnboardingController],
      providers: [
        { provide: OnboardingService, useValue: onboarding },
        { provide: AuthenticatedGuard, useValue: guard },
      ],
    })
      .overrideGuard(AuthenticatedGuard)
      .useValue(guard)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    guard.authorized = true;
    onboarding.getStatus.mockResolvedValue({
      data: { completed: false, completedAt: null },
    });
    onboarding.complete.mockResolvedValue({
      data: {
        completed: true,
        completedAt: new Date("2026-08-22T00:00:00Z"),
      },
    });
  });

  afterAll(async () => app.close());

  it("reads and completes only the authenticated user's onboarding", async () => {
    await request(app.getHttpServer()).get("/me/onboarding").expect(200);
    await request(app.getHttpServer())
      .post("/me/onboarding/complete")
      .send({ userId: "user-b" })
      .expect(200);

    expect(onboarding.getStatus).toHaveBeenCalledWith(USER_ID);
    expect(onboarding.complete).toHaveBeenCalledWith(USER_ID);
  });

  it("rejects anonymous access", async () => {
    guard.authorized = false;
    await request(app.getHttpServer()).get("/me/onboarding").expect(403);
    expect(onboarding.getStatus).not.toHaveBeenCalled();
  });
});
