import {
  chapters,
  releases,
  series,
  seriesSources,
  seriesTitles,
} from "./catalog.js";
import {
  libraryStatusEnum,
  providerEnum,
  seriesStatusEnum,
  seriesTitleTypeEnum,
  seriesTypeEnum,
  syncStatusEnum,
} from "./enums.js";
import {
  chapterProgressRelations,
  chaptersRelations,
  libraryEntriesRelations,
  releasesRelations,
  seriesRelations,
  seriesSourcesRelations,
  seriesTitlesRelations,
} from "./relations.js";
import { chapterProgress, libraryEntries } from "./user-data.js";

export {
  chapterProgress,
  chapterProgressRelations,
  chapters,
  chaptersRelations,
  libraryEntries,
  libraryEntriesRelations,
  libraryStatusEnum,
  providerEnum,
  releases,
  releasesRelations,
  series,
  seriesRelations,
  seriesSources,
  seriesSourcesRelations,
  seriesStatusEnum,
  seriesTitles,
  seriesTitlesRelations,
  seriesTitleTypeEnum,
  seriesTypeEnum,
  syncStatusEnum,
};

export const schema = {
  chapterProgress,
  chapterProgressRelations,
  chapters,
  chaptersRelations,
  releases,
  releasesRelations,
  libraryEntries,
  libraryEntriesRelations,
  series,
  seriesRelations,
  seriesSources,
  seriesSourcesRelations,
  seriesTitles,
  seriesTitlesRelations,
};
