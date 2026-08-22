import type { INestApplication } from "@nestjs/common";
import { ServiceUnavailableException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

import { CatalogController } from "./catalog.controller";
import { CatalogService } from "./catalog.service";
import { SyncSeriesChaptersService } from "./sync-series-chapters.service";

describe("CatalogController", () => {
  let app: INestApplication;
  const catalogService = {
    listLandingCovers: jest.fn(),
    searchSeries: jest.fn(),
    importSeries: jest.fn(),
  };
  const syncSeriesChaptersService = {
    execute: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [CatalogController],
      providers: [
        { provide: CatalogService, useValue: catalogService },
        {
          provide: SyncSeriesChaptersService,
          useValue: syncSeriesChaptersService,
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    catalogService.listLandingCovers.mockResolvedValue({
      data: [
        {
          id: "00000000-0000-4000-8000-000000000010",
          slug: "solo-leveling",
          title: "Solo Leveling",
          coverUrl: "https://cdn.mangaupdates.com/image/solo.jpg",
        },
      ],
    });
    catalogService.searchSeries.mockResolvedValue({
      data: [
        {
          provider: "MANGA_UPDATES",
          externalId: "11398765432",
          title: "Solo Leveling",
          type: "MANHWA",
        },
      ],
      pagination: { page: 1, perPage: 25, totalItems: 1, totalPages: 1 },
    });
    catalogService.importSeries.mockResolvedValue({
      data: {
        created: true,
        series: {
          id: "00000000-0000-4000-8000-000000000001",
          slug: "solo-leveling-mu-11398765432",
          title: "Solo Leveling",
          type: "MANHWA",
          status: "COMPLETED",
        },
        source: { provider: "MANGA_UPDATES", externalId: "11398765432" },
      },
    });
    syncSeriesChaptersService.execute.mockResolvedValue({
      data: {
        seriesId: "00000000-0000-4000-8000-000000000001",
        provider: "MANGA_UPDATES",
        receivedReleases: 22,
        resolvedReleases: 22,
        unresolvedReleases: 0,
        duplicateReleases: 0,
        chaptersDetected: 22,
        chaptersCreated: 22,
        chaptersExisting: 0,
        releasesCreated: 22,
        releasesExisting: 0,
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it("GET /series/landing-covers returns a bounded local catalog selection", async () => {
    await request(app.getHttpServer())
      .get("/series/landing-covers")
      .query({ limit: 38 })
      .expect(200)
      .expect(
        "Cache-Control",
        "public, max-age=300, stale-while-revalidate=3600",
      )
      .expect((response) => {
        expect(response.body.data[0].slug).toBe("solo-leveling");
      });

    expect(catalogService.listLandingCovers).toHaveBeenCalledWith({
      limit: 38,
    });

    await request(app.getHttpServer())
      .get("/series/landing-covers")
      .query({ limit: 41 })
      .expect(400);
  });

  it("GET /series/search validates defaults and returns the stable shape", async () => {
    await request(app.getHttpServer())
      .get("/series/search")
      .query({ q: "Solo Leveling" })
      .expect(200)
      .expect((response) => {
        expect(response.body.data[0].externalId).toBe("11398765432");
        expect(response.body.pagination.totalItems).toBe(1);
      });

    expect(catalogService.searchSeries).toHaveBeenCalledWith({
      q: "Solo Leveling",
      page: 1,
      limit: 25,
    });
  });

  it("GET /series/search rejects invalid queries", async () => {
    await request(app.getHttpServer())
      .get("/series/search")
      .query({ q: "x", limit: 10 })
      .expect(400)
      .expect((response) => {
        expect(response.body.code).toBe("VALIDATION_ERROR");
      });
  });

  it("POST /series/import accepts only provider and externalId", async () => {
    await request(app.getHttpServer())
      .post("/series/import")
      .send({ provider: "MANGA_UPDATES", externalId: "11398765432" })
      .expect(200)
      .expect((response) => {
        expect(response.body.data.created).toBe(true);
      });

    expect(catalogService.importSeries).toHaveBeenCalledWith({
      provider: "MANGA_UPDATES",
      externalId: "11398765432",
    });
  });

  it("POST /series/import rejects unknown providers and extra client data", async () => {
    await request(app.getHttpServer())
      .post("/series/import")
      .send({ provider: "UNKNOWN", externalId: "123" })
      .expect(400);

    await request(app.getHttpServer())
      .post("/series/import")
      .send({
        provider: "MANGA_UPDATES",
        externalId: "123",
        title: "client-controlled title",
      })
      .expect(400);
  });

  it("surfaces a clean provider unavailability response", async () => {
    catalogService.searchSeries.mockRejectedValueOnce(
      new ServiceUnavailableException({
        code: "PROVIDER_UNAVAILABLE",
        message: "MangaUpdates est momentanément indisponible.",
      }),
    );

    await request(app.getHttpServer())
      .get("/series/search")
      .query({ q: "Solo Leveling" })
      .expect(503)
      .expect((response) => {
        expect(response.body.code).toBe("PROVIDER_UNAVAILABLE");
      });
  });

  it("POST /series/:seriesId/sync-chapters validates the UUID before calling the service", async () => {
    await request(app.getHttpServer())
      .post("/series/00000000-0000-4000-8000-000000000001/sync-chapters")
      .expect(200)
      .expect((response) => {
        expect(response.body.data.chaptersCreated).toBe(22);
      });

    expect(syncSeriesChaptersService.execute).toHaveBeenCalledWith(
      "00000000-0000-4000-8000-000000000001",
    );

    jest.clearAllMocks();
    await request(app.getHttpServer())
      .post("/series/not-an-uuid/sync-chapters")
      .expect(400);
    expect(syncSeriesChaptersService.execute).not.toHaveBeenCalled();
  });
});
