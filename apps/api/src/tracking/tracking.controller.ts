import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";

import {
  AuthenticatedGuard,
  OptionalAuthenticatedGuard,
} from "../auth/auth.guards";
import { CurrentUser } from "../auth/current-user.decorator";
import type { AuthenticatedUser } from "../auth/auth.types";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import {
  addLibraryBodySchema,
  chapterProgressBodySchema,
  readThroughBodySchema,
  seriesDetailQuerySchema,
} from "./tracking.schemas";
import type {
  AddLibraryBody,
  ChapterProgressBody,
  ReadThroughBody,
  SeriesDetailQuery,
} from "./tracking.schemas";
import { TrackingService } from "./tracking.service";

@Controller("series")
export class SeriesTrackingController {
  constructor(
    @Inject(TrackingService) private readonly tracking: TrackingService,
  ) {}

  @Get(":slug")
  @UseGuards(OptionalAuthenticatedGuard)
  getSeries(
    @Param("slug") slug: string,
    @Query(new ZodValidationPipe(seriesDetailQuerySchema))
    query: SeriesDetailQuery,
    @CurrentUser() user: AuthenticatedUser | null,
  ) {
    return this.tracking.getSeries(
      slug,
      user?.id ?? null,
      query.page,
      query.limit,
    );
  }

  @Post(":seriesId/progress/read-through")
  @HttpCode(200)
  @UseGuards(AuthenticatedGuard)
  readThrough(
    @Param("seriesId", new ParseUUIDPipe({ version: "4" })) seriesId: string,
    @Body(new ZodValidationPipe(readThroughBodySchema)) body: ReadThroughBody,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tracking.readThrough(user.id, seriesId, body.chapterId);
  }
}

@Controller("library")
@UseGuards(AuthenticatedGuard)
export class LibraryController {
  constructor(
    @Inject(TrackingService) private readonly tracking: TrackingService,
  ) {}

  @Get()
  getLibrary(@CurrentUser() user: AuthenticatedUser) {
    return this.tracking.getLibrary(user.id);
  }

  @Post()
  @HttpCode(200)
  add(
    @Body(new ZodValidationPipe(addLibraryBodySchema)) body: AddLibraryBody,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tracking.addToLibrary(user.id, body.seriesId);
  }

  @Delete(":seriesId")
  @HttpCode(200)
  remove(
    @Param("seriesId", new ParseUUIDPipe({ version: "4" })) seriesId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tracking.removeFromLibrary(user.id, seriesId);
  }
}

@Controller("chapters")
export class ChapterProgressController {
  constructor(
    @Inject(TrackingService) private readonly tracking: TrackingService,
  ) {}

  @Put(":chapterId/progress")
  @UseGuards(AuthenticatedGuard)
  setProgress(
    @Param("chapterId", new ParseUUIDPipe({ version: "4" }))
    chapterId: string,
    @Body(new ZodValidationPipe(chapterProgressBodySchema))
    body: ChapterProgressBody,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tracking.setChapterRead(user.id, chapterId, body.read);
  }
}
