// Checks that a book from an import or a server has the right shape.

import { Chapter, Segment, WordCue, Book } from ".";

/** Rejects bad timing data early, because wrong numbers would break highlighting later. */
export function validateTimedBook(
  data: unknown,
  audioNames: string[],
  pageCount: number,
  allowEmptyPdfOnly = false,
): Chapter[] {
  const d = data as { chapters?: Array<Record<string, unknown>> };
  if (!d || !Array.isArray(d.chapters) || !d.chapters.length)
    throw new Error("The timing file needs a chapters list.");
  return d.chapters.map((chapter, i) => {
    if (
      chapter.skipByDefault !== undefined &&
      typeof chapter.skipByDefault !== "boolean"
    )
      throw Error("Chapter skip preference must be true or false.");
    const file = String(chapter.file || chapter.audio || "")
      .split("/")
      .pop()!;
    const textOnly = !file;
    if (chapter.segments !== undefined && !Array.isArray(chapter.segments))
      throw Error("Chapter passages must be a list.");
    if (
      textOnly
        ? !allowEmptyPdfOnly && !chapter.segments?.length
        : !audioNames.includes(file)
    )
      throw new Error(
        `Choose the audio file “${file || `chapter ${i + 1}`}” too.`,
      );
    const duration = Number(chapter.duration);
    if (!Number.isFinite(duration) || (textOnly ? duration < 0 : duration <= 0))
      throw new Error("Each timed chapter needs a positive duration.");
    let previous = -1;
    const source = (chapter.segments || []) as Segment[];
    const segments = source.map((s, segmentIndex) => {
      const start = Number(s.start),
        end = Number(s.end),
        page = Number(s.page);
      if (
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        start < 0 ||
        start < previous ||
        (textOnly ? end < start : end <= start) ||
        end > duration + 0.2 ||
        !Number.isInteger(page) ||
        page < 1 ||
        page > pageCount ||
        typeof s.text !== "string" ||
        !s.text.trim()
      )
        throw new Error("A passage has an invalid time, page number or text.");
      previous = end;
      if (
        s.continuesPreviousWord !== undefined &&
        (typeof s.continuesPreviousWord !== "boolean" ||
          (s.continuesPreviousWord &&
            (!segmentIndex ||
              source[segmentIndex - 1].continuesPreviousWord === true ||
              !/[\p{L}\p{N}]$/u.test(source[segmentIndex - 1].text) ||
              !/^[\p{L}\p{N}]/u.test(s.text))))
      )
        throw Error("A continued word needs adjacent source fragments.");
      let repairEnd = 0;
      if (s.readingEdits !== undefined) {
        if (!Array.isArray(s.readingEdits) || s.readingEdits.length > 100)
          throw Error("Reading repairs must be a bounded list.");
        for (const edit of s.readingEdits) {
          if (
            !edit ||
            !Number.isSafeInteger(edit.from) ||
            !Number.isSafeInteger(edit.to) ||
            edit.from < repairEnd ||
            edit.to <= edit.from ||
            edit.to > s.text.length ||
            edit.text !== ""
          )
            throw Error("A reading repair has invalid source offsets.");
          repairEnd = edit.to;
        }
      }
      let words: WordCue[] | undefined;
      if (s.words !== undefined) {
        if (!Array.isArray(s.words) || s.words.length > s.text.length)
          throw Error("Word timing data is invalid.");
        let previousTime = start,
          previousOffset = 0;
        words = s.words.map((w) => {
          if (
            !w ||
            !Number.isFinite(w.start) ||
            !Number.isFinite(w.end) ||
            w.start < previousTime - 0.001 ||
            w.start < start ||
            w.end <= w.start ||
            w.end > end + 0.001 ||
            !Number.isSafeInteger(w.from) ||
            !Number.isSafeInteger(w.to) ||
            w.from < previousOffset ||
            w.to <= w.from ||
            w.to > s.text.length ||
            !s.text.slice(w.from, w.to).trim()
          )
            throw Error("A word has invalid audio timing or text offsets.");
          previousTime = w.end;
          previousOffset = w.to;
          return { start: w.start, end: w.end, from: w.from, to: w.to };
        });
      }
      return {
        start,
        end,
        page,
        text: s.text,
        ...(words ? { words } : {}),
        ...(s.continuesPreviousWord !== undefined
          ? { continuesPreviousWord: s.continuesPreviousWord }
          : {}),
        ...(s.readingEdits
          ? { readingEdits: s.readingEdits.map((e) => ({ ...e })) }
          : {}),
      };
    });
    return {
      ...(chapter.skipByDefault !== undefined
        ? { skipByDefault: chapter.skipByDefault as boolean }
        : {}),
      title: String(chapter.title || `Chapter ${i + 1}`),
      file,
      audio: file,
      duration,
      segments,
    };
  });
}

/** Never trust a book file: it may come from an upload or the network. File addresses are restricted on purpose. */
export function validateBook(value: unknown): Book {
  const b = value as Book;
  if (
    !b ||
    typeof b.id !== "string" ||
    !/^[a-zA-Z0-9_-]+$/.test(b.id) ||
    typeof b.author !== "string" ||
    (b.pdf !== undefined && typeof b.pdf !== "string") ||
    typeof b.title !== "string" ||
    (b.coverTone !== undefined &&
      (!Number.isInteger(b.coverTone) || b.coverTone < 0 || b.coverTone > 5)) ||
    !Array.isArray(b.chapters) ||
    !b.chapters.length ||
    !Number.isInteger(b.pageCount) ||
    b.pageCount < 1 ||
    b.chapters.some(
      (c) =>
        !c ||
        typeof c.audio !== "string" ||
        (c.file !== undefined && typeof c.file !== "string") ||
        (c.firstPage !== undefined &&
          (!Number.isInteger(c.firstPage) ||
            c.firstPage < 1 ||
            c.firstPage > b.pageCount)),
    )
  )
    throw new Error("This book file is incomplete.");
  if (
    !b.pdf &&
    b.chapters.some((c) => !Array.isArray(c.segments) || !c.segments.length)
  )
    throw Error("A book without a PDF needs text in every chapter.");
  if (
    b.sourceBookId !== undefined &&
    (typeof b.sourceBookId !== "string" ||
      !/^[A-Za-z0-9_-]+$/.test(b.sourceBookId))
  )
    throw Error("A narration has an invalid source book.");
  if (
    b.preparedNarrations !== undefined &&
    (!b.preparedNarrations ||
      typeof b.preparedNarrations !== "object" ||
      Array.isArray(b.preparedNarrations) ||
      Object.entries(b.preparedNarrations).some(
        ([kind, url]) =>
          !["piper", "qwen"].includes(kind) ||
          typeof url !== "string" ||
          !url.startsWith(`/books/${b.id}/`) ||
          !/^\/books\/[A-Za-z0-9_-]+\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.json$/.test(
            url,
          ),
      ))
  )
    throw Error("A prepared narration has an invalid address.");
  if (
    b.editions !== undefined &&
    (!Array.isArray(b.editions) ||
      b.editions.length > 8 ||
      b.editions.some(
        (e) =>
          !e ||
          typeof e.label !== "string" ||
          e.label.length > 80 ||
          !["pdf", "epub"].includes(e.kind) ||
          typeof e.url !== "string" ||
          (e.pageCount !== undefined &&
            (!Number.isInteger(e.pageCount) ||
              e.pageCount < 1 ||
              e.pageCount > b.pageCount)) ||
          !e.url.startsWith(`/books/${b.id}/`) ||
          e.url.split("/").some((part) => part === "." || part === "..") ||
          !e.url.endsWith("." + e.kind) ||
          !/^\/books\/[A-Za-z0-9_-]+\/(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.(?:pdf|epub)$/.test(
            e.url,
          ),
      ))
  )
    throw Error("A book edition has an invalid address.");
  if (
    b.credits !== undefined &&
    (typeof b.credits !== "string" ||
      !b.credits.startsWith(`/books/${b.id}/`) ||
      b.credits.split("/").some((part) => part === "." || part === "..") ||
      !/^\/books\/[A-Za-z0-9_-]+\/(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.txt$/.test(
        b.credits,
      ))
  )
    throw Error("Book credits have an invalid address.");
  const chapters = validateTimedBook(
    b,
    b.chapters.map((c) => (c.file || c.audio).split("/").pop()!),
    b.pageCount,
    Boolean(b.pdf),
  ).map((c, i) => ({
    ...c,
    audio: b.chapters[i].audio,
    firstPage: b.chapters[i].firstPage || c.segments[0]?.page || 1,
  }));
  return {
    ...b,
    pdf: b.pdf || "",
    chapters,
    duration: chapters.reduce((n, c) => n + c.duration, 0),
  };
}
