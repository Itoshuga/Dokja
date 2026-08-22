import type {
  CanActivate,
  ExecutionContext,
  INestApplication,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

import {
  AuthenticatedGuard,
  OptionalAuthenticatedGuard,
} from "../auth/auth.guards";
import { SeriesTrackingController } from "./tracking.controller";
import { TrackingService } from "./tracking.service";

const USER_ID = "00000000-0000-4000-8000-0000000000a1";
const SERIES_ID = "00000000-0000-4000-8000-000000000010";
const CHAPTER_ID = "00000000-0000-4000-8000-000000000025";

class SessionGuard implements CanActivate {
  authorized = true;

  canActivate(context: ExecutionContext) {
    if (!this.authorized) return false;
    context.switchToHttp().getRequest().user = { id: USER_ID };
    return true;
  }
}

describe("initial progress routes", () => {
  let app: INestApplication;
  const guard = new SessionGuard();
  const tracking = {
    getSeries: jest.fn(),
    readThrough: jest.fn(),
    searchChapters: jest.fn(),
    setInitialProgress: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [SeriesTrackingController],
      providers: [
        { provide: TrackingService, useValue: tracking },
        { provide: AuthenticatedGuard, useValue: guard },
        { provide: OptionalAuthenticatedGuard, useValue: guard },
      ],
    })
      .overrideGuard(AuthenticatedGuard)
      .useValue(guard)
      .overrideGuard(OptionalAuthenticatedGuard)
      .useValue(guard)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    guard.authorized = true;
    tracking.searchChapters.mockResolvedValue({ data: [] });
    tracking.setInitialProgress.mockResolvedValue({ data: {} });
  });

  afterAll(async () => app.close());

  it("searches canonical decimal or special chapters without client user id", async () => {
    await request(app.getHttpServer())
      .get(`/series/${SERIES_ID}/chapters`)
      .query({ q: "10.5", limit: 20 })
      .expect(200);
    expect(tracking.searchChapters).toHaveBeenCalledWith(SERIES_ID, {
      q: "10.5",
      limit: 20,
    });

    await request(app.getHttpServer())
      .get(`/series/${SERIES_ID}/chapters`)
      .query({ q: "Special", limit: 20 })
      .expect(200);
    expect(tracking.searchChapters).toHaveBeenLastCalledWith(SERIES_ID, {
      q: "Special",
      limit: 20,
    });
  });

  it("validates and forwards the initial progress mode", async () => {
    await request(app.getHttpServer())
      .put(`/series/${SERIES_ID}/progress/initial`)
      .send({ mode: "READING", chapterId: CHAPTER_ID })
      .expect(200);
    expect(tracking.setInitialProgress).toHaveBeenCalledWith(
      USER_ID,
      SERIES_ID,
      { mode: "READING", chapterId: CHAPTER_ID },
    );

    await request(app.getHttpServer())
      .put(`/series/${SERIES_ID}/progress/initial`)
      .send({ mode: "READING", chapterId: "25" })
      .expect(400);
    await request(app.getHttpServer())
      .put(`/series/${SERIES_ID}/progress/initial`)
      .send({ mode: "USER_ACTION", chapterId: CHAPTER_ID })
      .expect(400);
  });

  it("requires authentication", async () => {
    guard.authorized = false;
    await request(app.getHttpServer())
      .put(`/series/${SERIES_ID}/progress/initial`)
      .send({ mode: "PLANNED" })
      .expect(403);
  });
});
