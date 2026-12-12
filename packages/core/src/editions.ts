/**
 * Lets one imported book hold several audio versions (for example different voices)
 * and switch between them without losing your place. Used by the web app.
 */
import { clamp, segmentAt, type Book, type Progress } from "./index";
import { narrationPosition } from "./narration-position";
import type { ReadingAnchor } from "./reading";

export type EditionAudio = { name: string; blob: Blob };
/** One audio version of a local book. `id` is the narration job id. */
export type BookEdition = {
  id: string;
  engine: string;
  engineUsed?: string;
  voice: string;
  label: string;
  createdAt: string;
  priceUsd: number;
  book: Book;
  audio: EditionAudio[];
};
/** `book` and `audio` always mirror the active edition, so readers need not know about editions. */
export type EditionRecord = {
  book: Book;
  audio: EditionAudio[];
  editions?: BookEdition[];
  activeEditionId?: string;
  removedEditionIds?: string[];
};
/** Audio attached or imported before editions existed. */
export const ORIGINAL_EDITION = "original";

/** Turns existing audio into an edition; records without audio are returned unchanged. */
export function withEditions<R extends EditionRecord>(record: R): R {
  if (record.editions?.length || !record.audio.length) return record;
  const original: BookEdition = {
    id: ORIGINAL_EDITION,
    engine: "",
    voice: "",
    label: "Original audio",
    createdAt: "",
    priceUsd: 0,
    book: record.book,
    audio: record.audio,
  };
  return { ...record, editions: [original], activeEditionId: ORIGINAL_EDITION };
}

export const knowsEdition = (record: EditionRecord, id: string) =>
  !!record.removedEditionIds?.includes(id) ||
  !!record.editions?.some((e) => e.id === id);

export function activateEdition<R extends EditionRecord>(
  record: R,
  id: string,
): R {
  const base = withEditions(record);
  const edition = base.editions?.find((e) => e.id === id);
  if (!edition || base.activeEditionId === id) return record;
  const { book } = base;
  return {
    ...base,
    activeEditionId: id,
    audio: edition.audio,
    // The identity belongs to the book, not to one of its recordings.
    book: {
      ...edition.book,
      id: book.id,
      title: book.title,
      author: book.author,
      pageCount: Math.max(book.pageCount, edition.book.pageCount),
      ...(book.coverTone !== undefined ? { coverTone: book.coverTone } : {}),
    },
  };
}

const sameFiles = (a: EditionAudio[], b: EditionAudio[]) =>
  a.length === b.length &&
  a.every((f, i) => f.name === b[i].name && f.blob.size === b[i].blob.size);

/** The first audio becomes active; later versions are added without switching. */
export function addEdition<R extends EditionRecord>(
  record: R,
  edition: BookEdition,
): R {
  if (knowsEdition(record, edition.id)) return record;
  const base = withEditions(record);
  const list = base.editions ?? [];
  // Audio attached before editions existed is recognised by its files, so it is not stored twice.
  const original = list.find(
    (e) => e.id === ORIGINAL_EDITION && sameFiles(e.audio, edition.audio),
  );
  const taken = new Set(list.filter((e) => e !== original).map((e) => e.label));
  let label = edition.label;
  for (let n = 2; taken.has(label); n++) label = `${edition.label} (${n})`;
  if (original) {
    const named = {
      ...edition,
      label,
      book: original.book,
      audio: original.audio,
    };
    return {
      ...base,
      editions: list.map((e) => (e === original ? named : e)),
      activeEditionId:
        base.activeEditionId === ORIGINAL_EDITION
          ? edition.id
          : base.activeEditionId,
    };
  }
  const next = { ...base, editions: [...list, { ...edition, label }] };
  return next.activeEditionId ? next : activateEdition(next, edition.id);
}

/** Deletes one version and remembers its id so it is not attached again. The last version stays. */
export function removeEdition<R extends EditionRecord>(
  record: R,
  id: string,
): R {
  const base = withEditions(record);
  const list = base.editions ?? [];
  const rest = list.filter((e) => e.id !== id);
  if (!rest.length || rest.length === list.length) return record;
  const next =
    base.activeEditionId === id
      ? activateEdition(base, rest[rest.length - 1].id)
      : base;
  return {
    ...next,
    editions: rest,
    removedEditionIds: [...(base.removedEditionIds ?? []), id],
  };
}

/** Saved progress is time based: keep the reading place by moving to the same passage in another version. */
export function switchProgress(
  progress: Progress,
  from: Book,
  to: Book,
): Progress {
  const place = (anchor: ReadingAnchor): ReadingAnchor => {
    const source = from.chapters[anchor.chapter]?.segments;
    // Different passage boundaries (e.g. an imported recording) are matched by their text.
    if (
      !source ||
      from.chapters.length !== to.chapters.length ||
      source.length !== to.chapters[anchor.chapter].segments.length
    )
      return narrationPosition(from, anchor.chapter, 0, to, anchor).reading;
    const same =
      source[anchor.segment]?.text ===
      to.chapters[anchor.chapter].segments[anchor.segment]?.text;
    return {
      chapter: anchor.chapter,
      segment: anchor.segment,
      offset: same ? anchor.offset : 0,
    };
  };
  const chapter = clamp(progress.chapter, 0, from.chapters.length - 1);
  const current = from.chapters[chapter];
  // Without audio there is no meaningful time, so the visible passage is the reading place.
  const spoken = current.duration > 0;
  const point = place(
    spoken
      ? {
          chapter,
          segment: Math.max(0, segmentAt(current.segments, progress.time)),
          offset: 0,
        }
      : (progress.reading ?? { chapter, segment: 0, offset: 0 }),
  );
  const target = to.chapters[point.chapter];
  const segment = target.segments[point.segment];
  return {
    ...progress,
    chapter: point.chapter,
    time:
      segment?.start ?? (spoken ? clamp(progress.time, 0, target.duration) : 0),
    page: segment?.page ?? target.firstPage ?? 1,
    reading: progress.reading ? place(progress.reading) : point,
  };
}

const engineNames: Record<string, string> = {
  qwen: "Qwen3-TTS",
  "qwen-audio-plus": "Qwen-Audio 3.1 Plus",
  chatterbox: "Chatterbox",
  kokoro: "Kokoro",
};
export const engineName = (id: string) => engineNames[id] ?? id;
export const voiceName = (id: string) =>
  id
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
export const VOICE_DESCRIPTIONS: Record<string, string> = {
  "stoic-calm": "Measured, calm & reflective",
  "warm-storyteller": "Warm, expressive storytelling",
  "modern-conversational": "Natural & relaxed pace",
  "academic-crisp": "Clear, structured & precise",
  "british-editorial": "Composed British narration",
};

export function humanizeVoiceLabel(raw?: string): string {
  if (!raw?.trim()) return "";
  let part =
    raw
      .split("/")
      .map((value) => value.trim())
      .filter(Boolean)
      .at(-1) ?? "";
  const [prefix, ...labels] = part
    .split(/Â?·/)
    .map((value) => value.trim())
    .filter(Boolean);
  if (
    /^(qwen|chatterbox|kokoro|alibaba|modal|piper|google)/i.test(
      prefix ?? "",
    ) &&
    labels.length
  )
    part = labels[0];
  if (part.toLowerCase() === "author sample") return "Custom Voice";
  return /^[a-z0-9-]+$/.test(part) ? voiceName(part) : part;
}

export const editionLabel = (_engine: string, voice: string) =>
  voice ? voiceName(voice) : "Audio edition";
/** At least two decimals, and never "$0.00" for an amount that is not zero. */
export const formatUsd = (usd: number) =>
  usd > 0 && usd < 0.01
    ? "less than $0.01"
    : "$" +
      usd.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 4,
      });
