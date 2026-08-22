import assert from "node:assert/strict";
import test from "node:test";

import { resolveInitialProgressStatus } from "../src/repositories/tracking.repository.js";

test("Finished completes only a canonically completed series", () => {
  assert.equal(
    resolveInitialProgressStatus("FINISHED", "COMPLETED"),
    "COMPLETED",
  );
  assert.equal(resolveInitialProgressStatus("FINISHED", "ONGOING"), "READING");
  assert.equal(resolveInitialProgressStatus("FINISHED", "HIATUS"), "READING");
});

test("Planned and Reading keep their explicit onboarding meanings", () => {
  assert.equal(resolveInitialProgressStatus("PLANNED", "COMPLETED"), "PLANNED");
  assert.equal(resolveInitialProgressStatus("READING", "COMPLETED"), "READING");
});
