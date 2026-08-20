import assert from "node:assert/strict";
import test from "node:test";

import {
  SyncFreshnessPolicy,
  createSyncFreshnessConfig,
} from "../src/index.js";

const policy = new SyncFreshnessPolicy(
  createSyncFreshnessConfig({
    hotFollowers: 100,
    warmFollowers: 10,
    coldFollowers: 1,
    hotIntervalMinutes: 15,
    warmIntervalMinutes: 60,
    coldIntervalMinutes: 360,
    dormantIntervalMinutes: 1_440,
    jitterPercent: 10,
  }),
);

test("classifies follower boundaries into HOT, WARM, COLD and DORMANT", () => {
  assert.equal(policy.classify(0), "DORMANT");
  assert.equal(policy.classify(1), "COLD");
  assert.equal(policy.classify(9), "COLD");
  assert.equal(policy.classify(10), "WARM");
  assert.equal(policy.classify(99), "WARM");
  assert.equal(policy.classify(100), "HOT");
});

test("computes next_sync_at from a controlled clock and bounded jitter", () => {
  const now = new Date("2026-08-20T12:00:00.000Z");

  assert.equal(
    policy.nextSyncAt("HOT", now, () => 0.5).toISOString(),
    "2026-08-20T12:15:00.000Z",
  );
  assert.equal(
    policy.nextSyncAt("HOT", now, () => 0).toISOString(),
    "2026-08-20T12:13:30.000Z",
  );
  assert.equal(
    policy.nextSyncAt("HOT", now, () => 1).toISOString(),
    "2026-08-20T12:16:30.000Z",
  );
});

test("uses next_sync_at as the stale boundary", () => {
  const now = new Date("2026-08-20T12:00:00.000Z");
  assert.equal(policy.isStale(null, now), true);
  assert.equal(policy.isStale(new Date("2026-08-20T12:00:00.000Z"), now), true);
  assert.equal(
    policy.isStale(new Date("2026-08-20T12:00:00.001Z"), now),
    false,
  );
});
