import assert from "node:assert/strict";
import test from "node:test";

import {
  MangaUpdatesClient,
  MangaUpdatesNormalizer,
  MangaUpdatesProvider,
  MangaUpdatesReleaseNormalizer,
  ProviderRegistry,
  UnsupportedProviderError,
} from "../src/index.js";

test("the registry resolves configured providers and rejects unsupported ones", () => {
  const provider = new MangaUpdatesProvider(
    new MangaUpdatesClient({ fetch: async () => new Response() }),
    new MangaUpdatesNormalizer(),
    new MangaUpdatesReleaseNormalizer(),
  );
  const registry = new ProviderRegistry([provider]);

  assert.equal(registry.get("MANGA_UPDATES"), provider);
  assert.deepEqual(registry.keys(), ["MANGA_UPDATES"]);
  assert.throws(() => registry.get("MANGADEX"), UnsupportedProviderError);
});
