"use client";

// Draws a paragraph with its highlights and the word being read.

import {
  narrationParts,
  type ReaderNote,
  type ReadingFragment,
} from "@audio-book-library/core";

/** Wraps words and saved highlights in tags so they can be coloured. */
export function markedText(
  fragment: ReadingFragment,
  notes: ReaderNote[],
  segment: import("@audio-book-library/core").Segment,
  current: number | undefined,
) {
  return narrationParts(
    fragment,
    notes,
    segment.words,
    segment.readingEdits,
  ).map((part, i) => {
    const text =
      part.wordFrom === undefined ? (
        part.text
      ) : (
        <span
          data-word-from={part.wordFrom}
          className={part.wordFrom === current ? "spoken-word" : undefined}
        >
          {part.text}
        </span>
      );
    return part.highlighted ? (
      <mark key={i}>{text}</mark>
    ) : (
      <span key={i}>{text}</span>
    );
  });
}
