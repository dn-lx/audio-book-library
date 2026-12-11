// Small helpers about a book's files, editions and web address.

import { type Book } from "@audio-book-library/core";

/** Object URLs created for a materialized local book. */
export const blobUrls = (book: Book) =>
  [book.pdf, book.cover, ...book.chapters.map((c) => c.audio)].filter(
    (u): u is string => !!u?.startsWith("blob:"),
  );

function isPiperEdition(edition: Book, source: Book) {
  return (
    !source.local &&
    !edition.local &&
    source.narration === "kokoro" &&
    edition.narration === "piper" &&
    edition.sourceBookId === source.id &&
    edition.id === `${source.id}-piper`
  );
}

/** The book named in the page address, if any. */
/** Reading it from the address lets a reload or the Back button reopen the same book. */
export function addressedBook() {
  if (!location.hash.startsWith("#read=")) return "";
  try {
    return decodeURIComponent(location.hash.slice(6));
  } catch {
    return "";
  }
}
