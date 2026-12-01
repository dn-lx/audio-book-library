import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { parseMarkdownToSource, validateNormalizedSource } from "../packages/core/src/index";

const sample = readFileSync("tests/fixtures/meditations-ingest.md", "utf8").replace(/^\uFEFF/, "");
test("normalizes Meditations Markdown", () => {
  const book = parseMarkdownToSource(sample, { sourceType: "github" });
  assert.equal(book.title, "Meditations");
  assert.equal(book.author, "Marcus Aurelius");
  assert.equal(book.chapters.length, 5);
  assert.equal(book.chapters[0].text, "A reflection on life.");
  assert.equal(book.chapters[4].text, "Be kind.");
  assert.deepEqual(validateNormalizedSource(book), book);
  assert.equal(parseMarkdownToSource(sample, { title: "Other", author: "Someone" }).title, "Other");
});
test("rejects malformed sources", () => {
  const book = parseMarkdownToSource(sample);
  assert.throws(() => validateNormalizedSource({ ...book, schemaVersion: 2 }));
  assert.throws(() => validateNormalizedSource({ ...book, chapters: [{ ...book.chapters[0], text: "wrong" }] }));
  assert.throws(() => validateNormalizedSource({ ...book, voicePreference: { engine: "unknown" } }));
});
