// Saves reading settings and keeps the view right when chapter, page or theme change.
import { useEffect } from "react";
import {
  type Progress,
  type ReadingAppearance,
  WordCue,
  Chapter,
  Book,
} from "@audio-book-library/core";
import type { Dispatch, SetStateAction, RefObject } from "react";
import type { AnnotationDraft } from "./types";
import { ReadingNavigation } from "../../lib/playback";

export function useReadingEffects({
  book,
  p,
  readingChapter,
  readSaved,
  writeSaved,
  chapter,
  setMode,
  previousReadingChapter,
  mode,
  follow,
  appearance,
  setAppearance,
  theme,
  paper,
  setSelection,
  pageIndex,
  currentWord,
  prose,
  trackingIndex,
}: {
  book: Book;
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
  readingChapter: number;
  readSaved: <T>(key: string, fallback: T) => T;
  writeSaved: (key: string, value: unknown, silent?: boolean) => boolean;
  chapter: Chapter;
  setMode: Dispatch<SetStateAction<"text" | "pdf">>;
  previousReadingChapter: RefObject<number>;
  mode: "text" | "pdf";
  follow: boolean;
  appearance: ReadingAppearance;
  setAppearance: Dispatch<SetStateAction<ReadingAppearance>>;
  theme: string;
  paper: RefObject<HTMLDivElement | null>;
  setSelection: Dispatch<SetStateAction<AnnotationDraft | null>>;
  pageIndex: number;
  currentWord: WordCue | null;
  prose: RefObject<HTMLElement | null>;
  trackingIndex: number;
}) {
  const textOnly = book.chapters.every((c) => !c.audio);
  useEffect(() => {
    if (!textOnly || p.loading || readingChapter === p.chapter) return;
    p.load(readingChapter, 0, false);
    const old = readSaved<Progress | null>("progress." + book.id, null);
    if (old)
      writeSaved("progress." + book.id, {
        ...old,
        chapter: readingChapter,
        time: 0,
      });
  }, [textOnly, readingChapter, p.loading]);
  useEffect(() => {
    if (!chapter.segments.length) {
      setMode("pdf");
      if (
        previousReadingChapter.current !== readingChapter &&
        book.timing !== "audio-only"
      )
        p.setPage(chapter.firstPage || 1);
    }
    previousReadingChapter.current = readingChapter;
  }, [readingChapter, chapter.segments, book.timing]);
  useEffect(() => {
    writeSaved("view." + book.id, mode);
    writeSaved("follow." + book.id, follow);
  }, [book.id, mode, follow]);
  useEffect(() => {
    writeSaved("reading.appearance", appearance);
  }, [appearance]);
  useEffect(() => {
    setAppearance((a) => ({
      ...a,
      surface:
        theme === "night"
          ? "night"
          : a.surface === "night"
            ? "paper"
            : a.surface,
    }));
  }, [theme]);
  useEffect(() => {
    paper.current?.scrollTo({ top: 0 });
    setSelection(null);
  }, [pageIndex, readingChapter]);
  useEffect(() => {
    if (
      !follow ||
      mode !== "text" ||
      !currentWord ||
      !paper.current ||
      !prose.current
    )
      return;
    const word = prose.current.querySelector<HTMLElement>(
      `[data-segment="${trackingIndex}"] [data-word-from="${currentWord.from}"]`,
    );
    if (!word) return;
    const bounds = paper.current.getBoundingClientRect(),
      target = word.getBoundingClientRect();
    if (target.bottom > bounds.bottom - 24)
      paper.current.scrollTop += target.bottom - bounds.bottom + 24;
    else if (target.top < bounds.top + 24)
      paper.current.scrollTop += target.top - bounds.top - 24;
  }, [
    follow,
    mode,
    currentWord?.from,
    trackingIndex,
    pageIndex,
    readingChapter,
  ]);
}
