import { test } from "node:test";
import assert from "node:assert/strict";
import { narrationFailureMessage } from "../packages/core/src/reader-account";

test("narration failures never expose worker internals to readers", () => {
  assert.equal(
    narrationFailureMessage("Library libcublas.so.12 is not found or cannot be loaded"),
    "Audio generation failed. Please try again.",
  );
  assert.equal(narrationFailureMessage(null), "Audio generation failed. Please try again.");
  const known = "The audio generator stopped responding. Please try again.";
  assert.equal(narrationFailureMessage(known), known);
});
