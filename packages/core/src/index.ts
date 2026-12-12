/**
 * The shared heart of PageChime, used by web, mobile and server.
 * Defines what a book is (chapters, passages, word timings), the helpers for
 * moving around in audio, and the checks every book must pass before it is opened.
 */
export type WordCue = { start: number; end: number; from: number; to: number };
/** Deletion-only reading repairs retain original text, cues and saved offsets. */
export type ReadingEdit = { from: number; to: number; text: string };
export type Segment = {
  start: number;
  end: number;
  page: number;
  text: string;
  words?: WordCue[];
  continuesPreviousWord?: boolean;
  readingEdits?: ReadingEdit[];
};
export type Chapter = {
  id?: string;
  skipByDefault?: boolean;
  title: string;
  audio: string;
  file?: string;
  duration: number;
  firstPage?: number;
  segments: Segment[];
};
export type Book = {
  id: string;
  title: string;
  subtitle?: string;
  author: string;
  description?: string;
  voice?: string;
  pageCount: number;
  pdf: string;
  cover?: string;
  coverTone?: number;
  chapters: Chapter[];
  duration: number;
  timing?: string;
  local?: boolean;
  narration?: "kokoro" | "google" | "piper" | "qwen";
  preparedNarrations?: { piper?: string; qwen?: string };
  sourceBookId?: string;
  alternateNarration?: string;
  editions?: {
    label: string;
    kind: "pdf" | "epub";
    url: string;
    pageCount?: number;
  }[];
  timingProvenance?: string;
  credits?: string;
};
export type Progress = {
  chapter: number;
  time: number;
  page: number;
  updated: number;
  view?: "text" | "pdf";
  follow?: boolean;
  reading?: import("./reading").ReadingAnchor;
};
export type Bookmark = {
  id: string;
  bookId: string;
  chapter: number;
  time: number;
  page: number;
  text: string;
  created: number;
  reading?: import("./reading").ReadingAnchor;
};
export const palette = {
  background: "#f5f3ec",
  paper: "#fffefb",
  ink: "#292e24",
  muted: "#73786b",
  accent: "#65704f",
  accentSoft: "#e9eddf",
  border: "#dfdfd3",
  terra: "#b46d48",
};
export const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(Number(v)) ? Number(v) : min));
export function formatTime(seconds: number, long = false) {
  const n = Math.floor(Math.max(0, Number(seconds) || 0));
  const h = Math.floor(n / 3600),
    m = Math.floor((n % 3600) / 60),
    s = n % 60;
  return h || long
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}
export function listeningLength(seconds: number) {
  if (!(seconds > 0)) return "Audio included";
  const h = Math.floor(seconds / 3600),
    m = Math.round((seconds % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m} min`;
}
/** Which passage is being spoken at this moment (-1 before the first one). */
export function segmentAt(segments: Segment[], time: number) {
  if (!segments?.length || time < segments[0].start) return -1;
  let lo = 0,
    hi = segments.length - 1;
  while (lo < hi) {
    const m = Math.ceil((lo + hi) / 2);
    if (segments[m].start <= time) lo = m;
    else hi = m - 1;
  }
  return lo;
}
export function globalPosition(
  chapters: Chapter[],
  chapter: number,
  time: number,
) {
  return (
    chapters.slice(0, chapter).reduce((n, x) => n + x.duration, 0) +
    clamp(time, 0, chapters[chapter]?.duration || 0)
  );
}
export function locatePosition(chapters: Chapter[], time: number) {
  let remaining = clamp(
    time,
    0,
    chapters.reduce((n, x) => n + x.duration, 0),
  );
  for (let i = 0; i < chapters.length; i++) {
    if (remaining < chapters[i].duration || i === chapters.length - 1)
      return { chapter: i, time: remaining };
    remaining -= chapters[i].duration;
  }
  return { chapter: 0, time: 0 };
}
/** References stay directly accessible while ordinary listening follows the main text. */
export function adjacentListeningChapter(
  chapters: Chapter[],
  from: number,
  direction: 1 | -1,
): number | null {
  for (let i = from + direction; i >= 0 && i < chapters.length; i += direction)
    if (!chapters[i].skipByDefault) return i;
  return null;
}
export function firstListeningChapter(chapters: Chapter[]) {
  return adjacentListeningChapter(chapters, -1, 1) ?? 0;
}
/** Skipping forward or back can cross into another chapter. */
export function skipListeningPosition(
  chapters: Chapter[],
  chapter: number,
  time: number,
  seconds: number,
) {
  if (!chapters.length) return { chapter: 0, time: 0 };
  let index = Math.trunc(clamp(chapter, 0, chapters.length - 1)),
    remaining =
      clamp(time, 0, chapters[index].duration) +
      (Number.isFinite(seconds) ? seconds : 0);
  while (remaining < 0) {
    const previous = adjacentListeningChapter(chapters, index, -1);
    if (previous === null) return { chapter: index, time: 0 };
    index = previous;
    remaining += chapters[index].duration;
  }
  while (remaining >= chapters[index].duration) {
    const next = adjacentListeningChapter(chapters, index, 1);
    if (next === null)
      return { chapter: index, time: chapters[index].duration };
    remaining -= chapters[index].duration;
    index = next;
  }
  return { chapter: index, time: remaining };
}

export * from "./reader-account";
export * from "./narration-position";

export * from "./reading";
export * from "./word-following";

export * from "./account-details";
export * from "./shared-book";

export * from "./source-package";

export * from "./editions";

export * from "./book-validation";
