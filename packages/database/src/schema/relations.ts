import { relations } from "drizzle-orm";

import {
  chapters,
  releases,
  series,
  seriesSources,
  seriesTitles,
} from "./catalog.js";
import { chapterProgress, libraryEntries } from "./user-data.js";

export const seriesRelations = relations(series, ({ many }) => ({
  chapters: many(chapters),
  libraryEntries: many(libraryEntries),
  sources: many(seriesSources),
  titles: many(seriesTitles),
}));

export const seriesTitlesRelations = relations(seriesTitles, ({ one }) => ({
  series: one(series, {
    fields: [seriesTitles.seriesId],
    references: [series.id],
  }),
}));

export const seriesSourcesRelations = relations(seriesSources, ({ one }) => ({
  series: one(series, {
    fields: [seriesSources.seriesId],
    references: [series.id],
  }),
}));

export const chaptersRelations = relations(chapters, ({ many, one }) => ({
  progress: many(chapterProgress),
  releases: many(releases),
  series: one(series, {
    fields: [chapters.seriesId],
    references: [series.id],
  }),
}));

export const releasesRelations = relations(releases, ({ one }) => ({
  chapter: one(chapters, {
    fields: [releases.chapterId],
    references: [chapters.id],
  }),
}));

export const libraryEntriesRelations = relations(libraryEntries, ({ one }) => ({
  series: one(series, {
    fields: [libraryEntries.seriesId],
    references: [series.id],
  }),
}));

export const chapterProgressRelations = relations(
  chapterProgress,
  ({ one }) => ({
    chapter: one(chapters, {
      fields: [chapterProgress.chapterId],
      references: [chapters.id],
    }),
  }),
);
