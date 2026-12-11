import {
  globalPosition,
  narrationOffset,
  readingProgress,
  segmentAt,
  type Book,
  type Progress,
} from "@audio-book-library/core";

/** Shelf percentage for a saved place, measured the same way as the reader's footer. */
export function savedPlacePercent(book: Book, progress: Progress, following: boolean) {
  const hasAudio = book.duration > 0 && book.chapters.some((c) => c.audio);
  const chapter = book.chapters[progress.chapter];
  const hasText = book.chapters.some((c) => c.segments.some((s) => s.text));
  if (hasText) {
    if (progress.reading && (!hasAudio || !following))
      return readingProgress(book.chapters, progress.reading);
    if (hasAudio && book.timing !== "audio-only" && chapter?.segments.length) {
      const segment = Math.max(0, segmentAt(chapter.segments, progress.time));
      return readingProgress(book.chapters, {
        chapter: progress.chapter,
        segment,
        offset: narrationOffset(chapter.segments[segment], progress.time),
      });
    }
  }
  if (hasAudio)
    return Math.min(100, Math.round((globalPosition(book.chapters, progress.chapter, progress.time) / book.duration) * 100));
  return book.pageCount > 1 ? Math.min(100, Math.round(((progress.page - 1) / (book.pageCount - 1)) * 100)) : 0;
}
