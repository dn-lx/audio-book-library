// What the reader remembers: follow audio, appearance, place, text or PDF view.
import { useEffect, useRef, useState } from "react";
import {
  clamp,
  readingAppearance,
  type ReadingAnchor,
  Book,
} from "@audio-book-library/core";
import { useAccount } from "../../lib/account";
import type { AnnotationDraft } from "./types";
import type { ReadingNavigation } from "../../lib/playback";

export function useReaderState({
  book,
  request,
  readSaved,
  initialPlace,
  p,
  audioIndex,
  writeSaved,
  fullscreen,
}: {
  book: Book;
  request: (ReadingNavigation & { id: number; bookId: string }) | null;
  readSaved: <T>(key: string, fallback: T) => T;
  initialPlace: ReadingAnchor | undefined;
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
  audioIndex: number;
  writeSaved: (key: string, value: unknown, silent?: boolean) => boolean;
  fullscreen: {
    active: boolean;
    notice: string;
    enterOnBookOpen: () => Promise<void>;
    exit: () => Promise<void>;
    toggle: () => Promise<void>;
  };
}) {
  const [follow, setFollow] = useState(
    book.timing === "audio-only"
      ? false
      : (request?.follow ?? readSaved("follow." + book.id, !initialPlace)),
  );
  const [appearance, setAppearance] = useState(() =>
    readingAppearance(readSaved("reading.appearance", null)),
  );
  const [anchor, setAnchor] = useState<ReadingAnchor>(() =>
    initialPlace &&
    Number.isInteger(initialPlace.chapter) &&
    initialPlace.chapter >= 0 &&
    initialPlace.chapter < book.chapters.length
      ? initialPlace
      : { chapter: p.chapter, segment: Math.max(0, audioIndex), offset: 0 },
  );
  const readingChapter = clamp(anchor.chapter, 0, book.chapters.length - 1),
    chapter = book.chapters[readingChapter];
  const previousReadingChapter = useRef(readingChapter);
  const [mode, setMode] = useState<"text" | "pdf">(() => {
    const saved = readSaved(
      "view." + book.id,
      chapter.segments.length ? "text" : "pdf",
    );
    return book.pdf && (saved === "pdf" || !chapter.segments.length)
      ? "pdf"
      : "text";
  });
  const [pdfEdition, setPdfEdition] = useState(() => {
    const saved = readSaved<unknown>("pdf.edition." + book.id, null);
    return typeof saved === "string" &&
      (saved === book.pdf ||
        book.editions?.some((e) => e.kind === "pdf" && e.url === saved))
      ? saved
      : book.pdf;
  });
  const { isGuest } = useAccount();
  const pdfPageCount =
    book.editions?.find((e) => e.url === pdfEdition)?.pageCount ||
    book.pageCount;
  useEffect(() => {
    if (mode === "pdf" && p.page > pdfPageCount) p.setPage(pdfPageCount);
  }, [pdfEdition, pdfPageCount, mode, p.page]);
  useEffect(() => {
    writeSaved("pdf.edition." + book.id, pdfEdition);
  }, [book.id, pdfEdition]);
  const [size, setSize] = useState({ width: 650, height: 560 });
  const {
    active: focus,
    toggle: toggleFullscreen,
    notice: fullscreenNotice,
  } = fullscreen;
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [selection, setSelection] = useState<AnnotationDraft | null>(null);
  const paper = useRef<HTMLDivElement>(null),
    prose = useRef<HTMLElement>(null),
    touch = useRef<{ x: number; y: number } | null>(null);

  return {
    size,
    appearance,
    chapter,
    anchor,
    readingChapter,
    paper,
    setSize,
    mode,
    focus,
    setAnchor,
    setFollow,
    follow,
    setMode,
    previousReadingChapter,
    setAppearance,
    setSelection,
    prose,
    pdfPageCount,
    fullscreenNotice,
    pdfEdition,
    setPdfEdition,
    appearanceOpen,
    setAppearanceOpen,
    isGuest,
    toggleFullscreen,
    touch,
    selection,
  };
}
