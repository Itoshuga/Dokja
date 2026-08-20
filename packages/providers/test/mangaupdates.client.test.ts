import assert from "node:assert/strict";
import test from "node:test";

import {
  MangaUpdatesClient,
  ProviderRateLimitError,
  ProviderResponseError,
  ProviderTimeoutError,
  ProviderUnavailableError,
} from "../src/index.js";
import {
  mangaUpdatesReleaseFixture,
  mangaUpdatesSearchFixture,
  mangaUpdatesSeriesFixture,
} from "./fixtures/mangaupdates.js";

function jsonResponse(body: unknown, status = 200, headers?: HeadersInit) {
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json", ...headers },
    status,
  });
}

test("searchSeries sends the documented request and validates the response", async () => {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  const fetchMock: typeof fetch = async (input, init) => {
    capturedUrl = String(input);
    capturedInit = init;
    return jsonResponse(mangaUpdatesSearchFixture);
  };
  const client = new MangaUpdatesClient({
    baseUrl: "https://api.mangaupdates.com/v1/",
    fetch: fetchMock,
  });

  const result = await client.searchSeries({
    query: " Solo Leveling ",
    page: 1,
    limit: 25,
  });

  assert.equal(capturedUrl, "https://api.mangaupdates.com/v1/series/search");
  assert.equal(capturedInit?.method, "POST");
  assert.deepEqual(JSON.parse(String(capturedInit?.body)), {
    page: 1,
    perpage: 25,
    search: "Solo Leveling",
    stype: "title",
  });
  assert.equal(result.items[0]?.record.title, "Solo Leveling");
  assert.deepEqual(result.pagination, {
    page: 1,
    perPage: 25,
    totalItems: 2,
    totalPages: 1,
  });
});

test("searchSeries normalizes blank optional metadata from MangaUpdates", async () => {
  const fetchMock: typeof fetch = async () =>
    jsonResponse({
      total_hits: 1,
      page: 1,
      per_page: 25,
      results: [
        {
          record: {
            series_id: 18903624023,
            title: "Aching",
            url: " ",
            description: "",
            type: "Manhwa",
            year: "   ",
            image: {
              url: {
                original: "",
                thumb: " ",
              },
            },
          },
          hit_title: "Aching",
        },
      ],
    });
  const client = new MangaUpdatesClient({ fetch: fetchMock });

  const result = await client.searchSeries({ query: "Aching" });

  assert.equal(result.items[0]?.record.description, null);
  assert.equal(result.items[0]?.record.year, null);
  assert.equal(result.items[0]?.record.url, null);
  assert.equal(result.items[0]?.record.image?.url?.original, null);
  assert.equal(result.items[0]?.record.image?.url?.thumb, null);
});

test("getSeries validates a successful detail response", async () => {
  const fetchMock: typeof fetch = async () =>
    jsonResponse(mangaUpdatesSeriesFixture);
  const client = new MangaUpdatesClient({ fetch: fetchMock });

  const result = await client.getSeries("11398765432");

  assert.equal(result.series_id, 11398765432);
  assert.equal(result.associated?.length, 4);
});

test("getSeriesReleases sends the documented series search and paginates", async () => {
  const requestBodies: unknown[] = [];
  const fetchMock: typeof fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as { page: number };
    requestBodies.push(body);

    if (body.page === 1) return jsonResponse(mangaUpdatesReleaseFixture);
    return jsonResponse({
      total_hits: 3,
      page: 2,
      per_page: 2,
      results: [
        {
          record: {
            id: 700000,
            chapter: "139",
            volume: "2",
            groups: [],
            release_date: "2021-02-10",
          },
        },
      ],
    });
  };
  const client = new MangaUpdatesClient({
    fetch: fetchMock,
    releasePageDelayMs: 0,
  });

  const result = await client.getSeriesReleases("15180124327");

  assert.equal(result.items.length, 3);
  assert.deepEqual(requestBodies, [
    {
      asc: "desc",
      include_metadata: false,
      orderby: "date",
      page: 1,
      perpage: 100,
      search: "15180124327",
      search_type: "series",
    },
    {
      asc: "desc",
      include_metadata: false,
      orderby: "date",
      page: 2,
      perpage: 100,
      search: "15180124327",
      search_type: "series",
    },
  ]);
  assert.deepEqual(result.pagination, {
    pagesFetched: 2,
    perPage: 2,
    totalItems: 3,
    totalPages: 2,
    truncated: false,
  });
});

test("getSeriesReleases reports when the page safety limit truncates results", async () => {
  const fetchMock: typeof fetch = async () =>
    jsonResponse(mangaUpdatesReleaseFixture);
  const client = new MangaUpdatesClient({
    fetch: fetchMock,
    releaseMaxPages: 1,
    releasePageDelayMs: 0,
  });

  const result = await client.getSeriesReleases("15180124327");

  assert.equal(result.items.length, 2);
  assert.equal(result.pagination.truncated, true);
  assert.equal(result.pagination.pagesFetched, 1);
});

test("getSeriesReleases rejects an invalid runtime response", async () => {
  const fetchMock: typeof fetch = async () =>
    jsonResponse({
      total_hits: 1,
      page: 1,
      per_page: 100,
      results: [{ record: { id: "not-a-number", chapter: "1" } }],
    });
  const client = new MangaUpdatesClient({ fetch: fetchMock });

  await assert.rejects(
    client.getSeriesReleases("15180124327"),
    ProviderResponseError,
  );
});

test("getSeriesReleases maps 5xx without retrying", async () => {
  let requestCount = 0;
  const fetchMock: typeof fetch = async () => {
    requestCount += 1;
    return jsonResponse({}, 503);
  };
  const client = new MangaUpdatesClient({ fetch: fetchMock });

  await assert.rejects(
    client.getSeriesReleases("15180124327"),
    ProviderUnavailableError,
  );
  assert.equal(requestCount, 1);
});

test("getSeriesReleases enforces the shared timeout", async () => {
  const fetchMock: typeof fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        reject(new DOMException("aborted", "AbortError"));
      });
    });
  const client = new MangaUpdatesClient({
    fetch: fetchMock,
    releasePageDelayMs: 0,
    timeoutMs: 5,
  });

  await assert.rejects(
    client.getSeriesReleases("15180124327"),
    ProviderTimeoutError,
  );
});

test("getSeriesReleases preserves 429 Retry-After without retrying", async () => {
  let requestCount = 0;
  const fetchMock: typeof fetch = async () => {
    requestCount += 1;
    return jsonResponse({}, 429, { "retry-after": "9" });
  };
  const client = new MangaUpdatesClient({ fetch: fetchMock });

  await assert.rejects(
    client.getSeriesReleases("15180124327"),
    (error: unknown) => {
      assert.ok(error instanceof ProviderRateLimitError);
      assert.equal(error.retryAfterSeconds, 9);
      return true;
    },
  );
  assert.equal(requestCount, 1);
});

test("invalid provider JSON is rejected before normalization", async () => {
  const fetchMock: typeof fetch = async () =>
    jsonResponse({ results: [{ record: { title: "Missing id" } }] });
  const client = new MangaUpdatesClient({ fetch: fetchMock });

  await assert.rejects(
    client.searchSeries({ query: "invalid" }),
    ProviderResponseError,
  );
});

test("5xx responses become a retryable provider unavailability", async () => {
  const fetchMock: typeof fetch = async () => jsonResponse({}, 503);
  const client = new MangaUpdatesClient({ fetch: fetchMock });

  await assert.rejects(
    client.getSeries("11398765432"),
    ProviderUnavailableError,
  );
});

test("timeouts abort the native fetch request", async () => {
  const fetchMock: typeof fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        reject(new DOMException("aborted", "AbortError"));
      });
    });
  const client = new MangaUpdatesClient({ fetch: fetchMock, timeoutMs: 5 });

  await assert.rejects(client.getSeries("11398765432"), ProviderTimeoutError);
});

test("429 responses preserve Retry-After without retrying automatically", async () => {
  let requestCount = 0;
  const fetchMock: typeof fetch = async () => {
    requestCount += 1;
    return jsonResponse({}, 429, { "retry-after": "12" });
  };
  const client = new MangaUpdatesClient({ fetch: fetchMock });

  await assert.rejects(client.getSeries("11398765432"), (error: unknown) => {
    assert.ok(error instanceof ProviderRateLimitError);
    assert.equal(error.retryAfterSeconds, 12);
    return true;
  });
  assert.equal(requestCount, 1);
});
