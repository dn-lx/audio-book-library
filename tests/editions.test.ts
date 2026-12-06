import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ORIGINAL_EDITION, activateEdition, addEdition, editionLabel, formatUsd, humanizeVoiceLabel, knowsEdition, removeEdition, switchProgress, withEditions,
  type Book, type BookEdition, type EditionRecord,
} from "../packages/core/src/index";

function book(starts: number[][], texts?: string[][]): Book {
  const chapters = starts.map((chapter, c) => {
    const spoken = chapter.some((s) => s > 0);
    return {
      title: `Chapter ${c + 1}`, audio: spoken ? `${c}.mp3` : "", duration: spoken ? chapter[chapter.length - 1] + 10 : 0,
      segments: chapter.map((start, s) => ({ text: texts?.[c][s] ?? `Passage ${c} ${s}.`, start, end: spoken ? start + 5 : 0, page: 1 })),
    };
  });
  return { id: "local-1", title: "Mine", author: "Me", pdf: "", pageCount: 1, duration: chapters.reduce((n, c) => n + c.duration, 0), chapters };
}
const files = (content: string) => [{ name: "0.mp3", blob: new Blob([content]) }];
const edition = (id: string, content = id, starts = [[0, 20]]): BookEdition => ({
  id, engine: "qwen", voice: "stoic-calm", label: editionLabel("qwen", "stoic-calm"), createdAt: "2026-12-03T00:00:00Z", priceUsd: 0.1,
  book: { ...book(starts), title: "From the bundle" }, audio: files(content),
});
const textOnly = (): EditionRecord => ({ book: book([[0, 0]]), audio: [] });

test("the first audio becomes active and later versions are added without switching", () => {
  const empty = textOnly();
  assert.equal(withEditions(empty), empty);
  const first = addEdition(empty, edition("a"));
  assert.equal(first.activeEditionId, "a");
  assert.equal(first.audio, first.editions![0].audio);
  assert.deepEqual([first.book.title, first.book.id, first.book.chapters[0].audio], ["Mine", "local-1", "0.mp3"]);
  const second = addEdition(first, edition("b"));
  assert.equal(second.activeEditionId, "a");
  assert.equal(second.audio, first.audio);
  assert.equal(second.book, first.book);
  assert.deepEqual(second.editions!.map((e) => e.label), ["Stoic Calm", "Stoic Calm (2)"]);
  assert.equal(addEdition(second, edition("b")), second);
  const switched = activateEdition(second, "b");
  assert.equal(switched.audio, switched.editions![1].audio);
  assert.equal(activateEdition(switched, "b"), switched);
  assert.equal(activateEdition(switched, "missing"), switched);
});

test("activating an edition keeps the book's selected cover tone", () => {
  const empty = textOnly();
  empty.book.coverTone = 0;
  const first = addEdition(empty, edition("a"));
  const other = edition("b");
  other.book.coverTone = 5;
  assert.equal(first.book.coverTone, 0);
  assert.equal(activateEdition(addEdition(first, other), "b").book.coverTone, 0);
});

test("existing audio becomes an edition without losing data, and is not stored twice", () => {
  const legacy: EditionRecord = { book: book([[0, 30]]), audio: files("old recording") };
  const added = addEdition(legacy, edition("b", "new"));
  assert.deepEqual(added.editions!.map((e) => e.id), [ORIGINAL_EDITION, "b"]);
  assert.equal(added.activeEditionId, ORIGINAL_EDITION);
  assert.equal(added.audio, legacy.audio);
  assert.equal(added.book, legacy.book);
  assert.equal(added.editions![0].book, legacy.book);
  // The job that produced the existing files only names them.
  const named = addEdition(legacy, edition("a", "old recording"));
  assert.deepEqual(named.editions!.map((e) => e.id), ["a"]);
  assert.equal(named.activeEditionId, "a");
  assert.equal(named.audio, legacy.audio);
});

test("a deleted version is remembered and the last one stays", () => {
  const two = addEdition(addEdition(textOnly(), edition("a")), edition("b"));
  const removed = removeEdition(two, "a");
  assert.deepEqual(removed.editions!.map((e) => e.id), ["b"]);
  assert.equal(removed.activeEditionId, "b");
  assert.equal(removed.audio, removed.editions![0].audio);
  assert.deepEqual(removed.removedEditionIds, ["a"]);
  assert.ok(knowsEdition(removed, "a"));
  assert.equal(addEdition(removed, edition("a")), removed);
  assert.equal(removeEdition(removed, "b"), removed);
  assert.equal(removeEdition(two, "b").activeEditionId, "a");
});

test("switching versions keeps the reading place at the same passage", () => {
  const from = book([[0, 20], [1, 30, 60]]), to = book([[0, 25], [2, 41, 83]]);
  const progress = { chapter: 1, time: 45, page: 1, updated: 1 };
  const moved = switchProgress(progress, from, to);
  assert.deepEqual([moved.chapter, moved.time], [1, 41]);
  assert.deepEqual(moved.reading, { chapter: 1, segment: 1, offset: 0 });
  // A separately browsed passage keeps its own anchor.
  const browsing = switchProgress({ ...progress, reading: { chapter: 0, segment: 1, offset: 4 } }, from, to);
  assert.deepEqual([browsing.chapter, browsing.time, browsing.reading], [1, 41, { chapter: 0, segment: 1, offset: 4 }]);
});

test("the first audio starts at the visible passage, and other passage boundaries match by text", () => {
  const unspoken = book([[0, 0, 0]]), spoken = book([[1, 12, 24]]);
  const first = switchProgress({ chapter: 0, time: 0, page: 1, updated: 1, reading: { chapter: 0, segment: 1, offset: 3 } }, unspoken, spoken);
  assert.deepEqual([first.time, first.reading], [12, { chapter: 0, segment: 1, offset: 3 }]);
  const a = "The first sentence is about mornings and light.", b = "The second sentence is about evenings and rain.";
  const split = book([[1, 15]], [[a, b]]), joined = book([[3], [9]], [[a], [b]]);
  const moved = switchProgress({ chapter: 0, time: 16, page: 1, updated: 1 }, split, joined);
  assert.deepEqual([moved.chapter, moved.time], [1, 9]);
});

test("prices and labels read clearly", () => {
  assert.equal(formatUsd(0.12), "$0.12");
  assert.equal(formatUsd(0.1), "$0.10");
  assert.equal(formatUsd(0.1234), "$0.1234");
  assert.equal(formatUsd(0.0003), "less than $0.01");
  assert.equal(formatUsd(0), "$0.00");
  assert.equal(editionLabel("qwen", "british-editorial"), "British Editorial");
  assert.equal(editionLabel("qwen", ""), "Audio edition");
});

test("legacy and current voice labels display the voice name", () => {
  for (const [raw, label] of [
    ["qwen-audio-3.1-tts-plus / longanhuan_v3.1 / british-editorial", "British Editorial"],
    ["qwen / stoic-calm / ", "Stoic Calm"],
    ["Qwen3-TTS Â· British Editorial", "British Editorial"],
    ["Qwen-Audio 3.1 Plus · Stoic Calm", "Stoic Calm"],
    ["Kokoro · Emma · British English · female", "Emma"],
    ["Piper · Cori", "Cori"],
    ["author sample", "Custom Voice"],
    ["  ", ""],
    [undefined, ""],
  ] as const) assert.equal(humanizeVoiceLabel(raw), label);
});
