"use client";

// Previous and next page, and where you are in the book.
import { ArrowLeft, ArrowRight } from "@phosphor-icons/react";
import {
  clamp,
  readingProgress,
  ReadingPage,
  ReadingAnchor,
  Book,
} from "@audio-book-library/core";
import type { Dispatch, SetStateAction } from "react";
import { ReadingNavigation } from "../../lib/playback";

export function PageNav({
  mode,
  previousDisabled,
  turn,
  pdfPageCount,
  p,
  setFollow,
  pageIndex,
  pages,
  book,
  anchor,
  readingChapter,
  nextDisabled,
}: {
  mode: "text" | "pdf";
  previousDisabled: boolean;
  turn: (direction: number) => void;
  pdfPageCount: number;
  p: {
    clock: () => number;
    readingRequest: (ReadingNavigation & { id: number; bookId: string }) | null;
    book: Book | null;
    chapter: number;
    previousChapter: number | null;
    nextChapter: number | null;
    time: number;
    page: number;
    setPage: (value: number) => void;
    playing: boolean;
    loading: boolean;
    failed: boolean;
    rate: number;
    sleep: number;
    load: (
      index: number,
      position?: number,
      autoplay?: boolean,
      newBook?: Book | undefined,
      reading?: ReadingNavigation | undefined,
    ) => void;
    toggle: () => void;
    seek: (t: number) => void;
    skip: (seconds: number) => void;
    open: (b: Book, autoplay?: boolean) => void;
    close: () => void;
    setRate: (value: number) => void;
    setSleepTimer: (minutes: number) => void;
    pause: () => void | undefined;
    setVolume: (v: number) => void;
  };
  setFollow: Dispatch<SetStateAction<boolean>>;
  pageIndex: number;
  pages: ReadingPage[];
  book: Book;
  anchor: ReadingAnchor;
  readingChapter: number;
  nextDisabled: boolean;
}) {
  return (
    <nav
      className="ebook-page-navigation"
      aria-label={mode === "pdf" ? "PDF pages" : "Reading pages"}
    >
      <button
        className="ebook-page-turn"
        aria-label={
          mode === "pdf" ? "Previous PDF page" : "Previous reading page"
        }
        disabled={previousDisabled}
        onClick={() => turn(-1)}
      >
        <ArrowLeft size={19} />
        <span>Previous</span>
      </button>
      <div className="ebook-page-status">
        {mode === "pdf" ? (
          <label>
            Page{" "}
            <input
              aria-label="PDF page number"
              type="number"
              min={1}
              max={pdfPageCount}
              value={p.page}
              onChange={(e) => {
                setFollow(false);
                p.setPage(clamp(Number(e.target.value), 1, pdfPageCount));
              }}
            />{" "}
            of {pdfPageCount}
          </label>
        ) : (
          <>
            <span aria-live="polite">
              Page {pageIndex + 1} of {Math.max(1, pages.length)}
            </span>
            <small>
              in this chapter ·{" "}
              {readingProgress(book.chapters, {
                ...anchor,
                chapter: readingChapter,
              })}
              % through the book
            </small>
          </>
        )}
      </div>
      <button
        className="ebook-page-turn"
        aria-label={mode === "pdf" ? "Next PDF page" : "Next reading page"}
        disabled={nextDisabled}
        onClick={() => turn(1)}
      >
        <span>Next</span>
        <ArrowRight size={19} />
      </button>
    </nav>
  );
}
