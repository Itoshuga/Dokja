import type {
  CanActivate,
  ExecutionContext,
  INestApplication,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

import { AuthenticatedGuard } from "../auth/auth.guards";
import { ActivityController } from "./activity.controller";
import { ActivityService } from "./activity.service";

const USER_ID = "00000000-0000-4000-8000-0000000000a1";

class SessionGuard implements CanActivate {
  authorized = true;

  canActivate(context: ExecutionContext) {
    if (!this.authorized) return false;
    context.switchToHttp().getRequest().user = { id: USER_ID };
    return true;
  }
}

describe("ActivityController", () => {
  let app: INestApplication;
  const guard = new SessionGuard();
  const activity = { list: jest.fn() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ActivityController],
      providers: [
        { provide: ActivityService, useValue: activity },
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
    activity.list.mockResolvedValue({ data: { items: [], nextCursor: null } });
  });

  afterAll(async () => app.close());

  it("derives the owner and validates filters", async () => {
    await request(app.getHttpServer())
      .get("/activity?scope=all&type=MANHWA&limit=10")
      .expect(200);
    expect(activity.list).toHaveBeenCalledWith(USER_ID, {
      scope: "all",
      type: "MANHWA",
      limit: 10,
    });
  });

  it("rejects invalid type filters", async () => {
    await request(app.getHttpServer())
      .get("/activity?type=LIGHT_NOVEL")
      .expect(400);
    expect(activity.list).not.toHaveBeenCalled();
  });

  it("rejects anonymous access", async () => {
    guard.authorized = false;
    await request(app.getHttpServer()).get("/activity").expect(403);
    expect(activity.list).not.toHaveBeenCalled();
  });
});
