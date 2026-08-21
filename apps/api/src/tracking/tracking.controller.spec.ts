import type {
  CanActivate,
  ExecutionContext,
  INestApplication,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

import { AuthenticatedGuard } from "../auth/auth.guards";
import { LibraryController } from "./tracking.controller";
import { TrackingService } from "./tracking.service";

const USER_ID = "00000000-0000-4000-8000-0000000000a1";
const SERIES_ID = "00000000-0000-4000-8000-000000000010";

class SessionGuard implements CanActivate {
  authorized = true;

  canActivate(context: ExecutionContext) {
    if (!this.authorized) return false;
    context.switchToHttp().getRequest().user = { id: USER_ID };
    return true;
  }
}

describe("LibraryController", () => {
  let app: INestApplication;
  const guard = new SessionGuard();
  const tracking = {
    getLibrary: jest.fn(),
    addToLibrary: jest.fn(),
    updateLibraryStatus: jest.fn(),
    removeFromLibrary: jest.fn(),
    setNewChapterNotifications: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [LibraryController],
      providers: [
        { provide: TrackingService, useValue: tracking },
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
    tracking.getLibrary.mockResolvedValue({ data: { items: [] } });
    tracking.updateLibraryStatus.mockResolvedValue({
      data: {
        seriesId: SERIES_ID,
        status: "PAUSED",
        notifyNewChapters: false,
      },
    });
  });

  afterAll(async () => app.close());

  it("filters, searches, sorts and paginates with the authenticated user", async () => {
    await request(app.getHttpServer())
      .get("/library")
      .query({
        status: "READING",
        q: "solo",
        sort: "TITLE",
        page: 2,
        limit: 12,
      })
      .expect(200);

    expect(tracking.getLibrary).toHaveBeenCalledWith(USER_ID, {
      status: "READING",
      q: "solo",
      sort: "TITLE",
      page: 2,
      limit: 12,
    });
  });

  it("patches a canonical status without accepting a client user id", async () => {
    await request(app.getHttpServer())
      .patch(`/library/${SERIES_ID}`)
      .send({ status: "PAUSED" })
      .expect(200);
    expect(tracking.updateLibraryStatus).toHaveBeenCalledWith(
      USER_ID,
      SERIES_ID,
      "PAUSED",
    );

    await request(app.getHttpServer())
      .patch(`/library/${SERIES_ID}`)
      .send({ status: "PAUSED", userId: "user-b" })
      .expect(400);
  });

  it("rejects invalid statuses and unauthenticated access", async () => {
    await request(app.getHttpServer())
      .patch(`/library/${SERIES_ID}`)
      .send({ status: "watching" })
      .expect(400);
    expect(tracking.updateLibraryStatus).not.toHaveBeenCalled();

    guard.authorized = false;
    await request(app.getHttpServer()).get("/library").expect(403);
    expect(tracking.getLibrary).not.toHaveBeenCalled();
  });
});
