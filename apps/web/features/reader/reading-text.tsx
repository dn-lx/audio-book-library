"use client";

// The text of the current page, with highlights and the spoken word.
import { type CSSProperties } from "react";
import { Leaf, Play } from "@phosphor-icons/react";
import {
  readingParagraphs,
  readingDisplay,
  WordCue,
  ReadingPage,
  ReadingAppearance,
  ReaderNote,
  Chapter,
  Book,
} from "@audio-book-library/core";
import { markedText } from "./marked-text";
import type { RefObject, Dispatch, SetStateAction } from "react";
import { ReadingNavigation } from "../../lib/playback";

export function ReadingText({
  prose,
  appearance,
  pageIndex,
  readingChapter,
  chapter,
  visible,
  activeIndex,
  p,
  setFollow,
  chapterNotes,
  trackingIndex,
  currentWord,
  pages,
  book,
}: {
  prose: RefObject<HTMLElement | null>;
  appearance: ReadingAppearance;
  pageIndex: number;
  readingChapter: number;
  chapter: Chapter;
  visible: ReadingPage;
  activeIndex: number;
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
  chapterNotes: ReaderNote[];
  trackingIndex: number;
  currentWord: WordCue | null;
  pages: ReadingPage[];
  book: Book;
}) {
  return (
    <article
      ref={prose}
      className={`ebook-prose font-${appearance.font}`}
      aria-label="Book text"
      style={
        {
          fontSize: appearance.size,
          lineHeight: appearance.leading,
        } as CSSProperties
      }
    >
      {pageIndex === 0 && (
        <div className="ebook-chapter-opening">
          <span>CHAPTER {String(readingChapter + 1).padStart(2, "0")}</span>
          <h2>{chapter.title}</h2>
          <div />
        </div>
      )}
      {readingParagraphs(visible).map((group) => {
        const f = group[0];
        const spoken = group.some((part) => part.segment === activeIndex);
        return (
          <p
            key={`${f.segment}-${f.start}`}
            className={`passage ebook-passage ${f.heading ? "passage-heading" : ""} ${spoken ? "spoken" : ""}`}
            aria-current={spoken ? "true" : undefined}
          >
            {chapter.audio && (
              <button
                className="passage-listen"
                aria-label={`Listen from: ${f.text.slice(0, 95)}`}
                title="Listen from here"
                onClick={() => {
                  p.load(
                    readingChapter,
                    chapter.segments[f.segment].start,
                    true,
                  );
                  setFollow(true);
                }}
              >
                <Play size={13} weight="fill" />
              </button>
            )}
            {group.map((f) => (
              <span
                key={`${f.segment}-${f.start}`}
                data-fragment="true"
                data-segment={f.segment}
                data-start={f.start}
                data-offsets={
                  chapter.segments[f.segment].readingEdits?.length
                    ? JSON.stringify(
                        readingDisplay(
                          f,
                          chapter.segments[f.segment].readingEdits,
                        ).offsets,
                      )
                    : undefined
                }
              >
                {markedText(
                  f,
                  chapterNotes,
                  chapter.segments[f.segment],
                  f.segment === trackingIndex ? currentWord?.from : undefined,
                )}
              </span>
            ))}
          </p>
        );
      })}
      {pageIndex === pages.length - 1 && (
        <div
          className="ebook-chapter-ending"
          role="separator"
          aria-label={
            readingChapter === book.chapters.length - 1
              ? "End of book"
              : "End of chapter"
          }
        >
          <span />
          <Leaf size={18} />
          <span />
        </div>
      )}
    </article>
  );
}
