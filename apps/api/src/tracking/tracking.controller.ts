import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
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
  chapterPickerQuerySchema,
  initialProgressBodySchema,
  libraryQuerySchema,
  readThroughBodySchema,
  notificationPreferenceBodySchema,
  seriesDetailQuerySchema,
  updateLibraryBodySchema,
} from "./tracking.schemas";
import type {
  AddLibraryBody,
  ChapterProgressBody,
  ChapterPickerQuery,
  InitialProgressBody,
  LibraryQuery,
  ReadThroughBody,
  NotificationPreferenceBody,
  SeriesDetailQuery,
  UpdateLibraryBody,
} from "./tracking.schemas";
import { TrackingService } from "./tracking.service";

@Controller("series")
export class SeriesTrackingController {
  constructor(
    @Inject(TrackingService) private readonly tracking: TrackingService,
  ) {}

  @Get(":seriesId/chapters")
  @UseGuards(AuthenticatedGuard)
  searchChapters(
    @Param("seriesId", new ParseUUIDPipe({ version: "4" })) seriesId: string,
    @Query(new ZodValidationPipe(chapterPickerQuerySchema))
    query: ChapterPickerQuery,
  ) {
    return this.tracking.searchChapters(seriesId, query);
  }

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
      query.chapter ?? null,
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

  @Put(":seriesId/progress/initial")
  @UseGuards(AuthenticatedGuard)
  setInitialProgress(
    @Param("seriesId", new ParseUUIDPipe({ version: "4" })) seriesId: string,
    @Body(new ZodValidationPipe(initialProgressBodySchema))
    body: InitialProgressBody,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tracking.setInitialProgress(user.id, seriesId, body);
  }
}

@Controller("library")
@UseGuards(AuthenticatedGuard)
export class LibraryController {
  constructor(
    @Inject(TrackingService) private readonly tracking: TrackingService,
  ) {}

  @Get()
  getLibrary(
    @Query(new ZodValidationPipe(libraryQuerySchema)) query: LibraryQuery,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tracking.getLibrary(user.id, query);
  }

  @Post()
  @HttpCode(200)
  add(
    @Body(new ZodValidationPipe(addLibraryBodySchema)) body: AddLibraryBody,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tracking.addToLibrary(user.id, body.seriesId, body.status);
  }

  @Patch(":seriesId")
  update(
    @Param("seriesId", new ParseUUIDPipe({ version: "4" })) seriesId: string,
    @Body(new ZodValidationPipe(updateLibraryBodySchema))
    body: UpdateLibraryBody,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tracking.updateLibraryStatus(user.id, seriesId, body.status);
  }

  @Delete(":seriesId")
  @HttpCode(200)
  remove(
    @Param("seriesId", new ParseUUIDPipe({ version: "4" })) seriesId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tracking.removeFromLibrary(user.id, seriesId);
  }

  @Patch(":seriesId/notifications")
  setNotifications(
    @Param("seriesId", new ParseUUIDPipe({ version: "4" })) seriesId: string,
    @Body(new ZodValidationPipe(notificationPreferenceBodySchema))
    body: NotificationPreferenceBody,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tracking.setNewChapterNotifications(
      user.id,
      seriesId,
      body.enabled,
    );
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
