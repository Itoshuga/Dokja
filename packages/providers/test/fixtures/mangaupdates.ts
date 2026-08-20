import type {
  MangaUpdatesReleaseSearchResponse,
  MangaUpdatesSearchResponse,
  MangaUpdatesSeriesDto,
} from "../../src/index.js";

export const mangaUpdatesSearchFixture = {
  total_hits: 2,
  page: 1,
  per_page: 25,
  results: [
    {
      record: {
        series_id: 11398765432,
        title: "Solo Leveling",
        url: "https://www.mangaupdates.com/series/11398765432/solo-leveling",
        description: "A hunter receives a mysterious power.",
        image: {
          url: {
            original: "https://cdn.mangaupdates.com/image/solo-leveling.jpg",
            thumb: "https://cdn.mangaupdates.com/image/solo-leveling-thumb.jpg",
          },
          height: 600,
          width: 400,
        },
        type: "Manhwa",
        year: "2018",
      },
      hit_title: "Solo Leveling",
    },
    {
      record: {
        series_id: 987654321,
        title: "Solo Login",
        type: "Webtoon",
        year: "2020",
      },
      hit_title: "Solo Login",
    },
  ],
} as const satisfies MangaUpdatesSearchResponse;

export const mangaUpdatesSeriesFixture = {
  ...mangaUpdatesSearchFixture.results[0].record,
  associated: [
    { title: "Na Honjaman Level Up" },
    { title: "I Alone Level Up" },
    { title: " na honjaman level up " },
    { title: "Solo Leveling" },
  ],
  status: "Complete",
  completed: true,
} as const satisfies MangaUpdatesSeriesDto;

export const mangaUpdatesReleaseFixture = {
  total_hits: 3,
  page: 1,
  per_page: 2,
  results: [
    {
      record: {
        id: 549206,
        title: "Solo Leveling",
        volume: "1",
        chapter: "0",
        groups: [
          {
            name: "SukiDevil Scans",
            group_id: 65509468756,
            url: "https://www.mangaupdates.com/group/u3en9lg/sukidevil-scans",
          },
        ],
        release_date: "2019-06-14",
      },
    },
    {
      record: {
        id: 689666,
        title: "Solo Leveling",
        volume: "2",
        chapter: "138.5",
        groups: [{ name: "WDWeebtoons", group_id: 21655549787 }],
        release_date: "2021-02-03",
      },
    },
  ],
} as const satisfies MangaUpdatesReleaseSearchResponse;
