import type {
  CanActivate,
  ExecutionContext,
  INestApplication,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

import { AuthenticatedGuard } from "../auth/auth.guards";
import { HomeController } from "./home.controller";
import { HomeService } from "./home.service";

const USER_ID = "00000000-0000-4000-8000-0000000000a1";

class SessionGuard implements CanActivate {
  authorized = true;

  canActivate(context: ExecutionContext) {
    if (!this.authorized) return false;
    context.switchToHttp().getRequest().user = { id: USER_ID };
    return true;
  }
}

describe("HomeController", () => {
  let app: INestApplication;
  const guard = new SessionGuard();
  const home = { getHome: jest.fn() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HomeController],
      providers: [
        { provide: HomeService, useValue: home },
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
    home.getHome.mockResolvedValue({
      data: {
        libraryCount: 0,
        continueReading: [],
        newChapters: [],
        upToDate: [],
        recentlyRead: [],
        planned: [],
      },
    });
  });

  afterAll(async () => app.close());

  it("derives the Home owner from the authenticated session", async () => {
    await request(app.getHttpServer()).get("/home").expect(200);
    expect(home.getHome).toHaveBeenCalledWith(USER_ID);
  });

  it("rejects anonymous Home access", async () => {
    guard.authorized = false;
    await request(app.getHttpServer()).get("/home").expect(403);
    expect(home.getHome).not.toHaveBeenCalled();
  });
});
