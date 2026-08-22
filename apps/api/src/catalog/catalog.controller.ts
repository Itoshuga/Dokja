import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from "@nestjs/common";

import { ZodValidationPipe } from "../common/zod-validation.pipe";
import {
  importSeriesBodySchema,
  landingCoversQuerySchema,
  searchSeriesQuerySchema,
} from "./catalog.schemas";
import type {
  ImportSeriesBody,
  LandingCoversQuery,
  SearchSeriesQuery,
} from "./catalog.schemas";
import { CatalogService } from "./catalog.service";
import { SyncSeriesChaptersService } from "./sync-series-chapters.service";

@Controller("series")
export class CatalogController {
  constructor(
    @Inject(CatalogService) private readonly catalogService: CatalogService,
    @Inject(SyncSeriesChaptersService)
    private readonly syncSeriesChaptersService: SyncSeriesChaptersService,
  ) {}

  @Get("landing-covers")
  @Header("Cache-Control", "public, max-age=300, stale-while-revalidate=3600")
  landingCovers(
    @Query(new ZodValidationPipe(landingCoversQuerySchema))
    query: LandingCoversQuery,
  ) {
    return this.catalogService.listLandingCovers(query);
  }

  @Get("search")
  searchSeries(
    @Query(new ZodValidationPipe(searchSeriesQuerySchema))
    query: SearchSeriesQuery,
  ) {
    return this.catalogService.searchSeries(query);
  }

  @Post("import")
  @HttpCode(200)
  importSeries(
    @Body(new ZodValidationPipe(importSeriesBodySchema)) body: ImportSeriesBody,
  ) {
    return this.catalogService.importSeries(body);
  }

  @Post(":seriesId/sync-chapters")
  @HttpCode(200)
  syncChapters(
    @Param("seriesId", new ParseUUIDPipe({ version: "4" })) seriesId: string,
  ) {
    return this.syncSeriesChaptersService.execute(seriesId);
  }
}
