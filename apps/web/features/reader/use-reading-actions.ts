// Turning pages, bookmarking, keyboard keys and text selection.
import { useEffect } from "react";
import {
  clamp,
  readingAnchorAt,
  adjacentListeningChapter,
  type Bookmark,
  type Progress,
  type ReadingAnchor,
  type ReadingAppearance,
  ReadingPage,
  Chapter,
  Book,
} from "@audio-book-library/core";
import type { Dispatch, SetStateAction, RefObject } from "react";
import type { AnnotationDraft } from "./types";
import { ReadingNavigation } from "../../lib/playback";

export function useReadingActions({
  setAnchor,
  readSaved,
  book,
  writeSaved,
  p,
  setFollow,
  setSelection,
  mode,
  pdfPageCount,
  pageIndex,
  pages,
  readingChapter,
  visible,
  addMark,
  chapter,
  setAppearance,
  onTheme,
  prose,
}: {
  setAnchor: Dispatch<SetStateAction<ReadingAnchor>>;
  readSaved: <T>(key: string, fallback: T) => T;
  book: Book;
  writeSaved: (key: string, value: unknown, silent?: boolean) => boolean;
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
  setSelection: Dispatch<SetStateAction<AnnotationDraft | null>>;
  mode: "text" | "pdf";
  pdfPageCount: number;
  pageIndex: number;
  pages: ReadingPage[];
  readingChapter: number;
  visible: ReadingPage;
  addMark: (location?: Partial<Bookmark> | undefined) => void;
  chapter: Chapter;
  setAppearance: Dispatch<SetStateAction<ReadingAppearance>>;
  onTheme: (theme: string) => void;
  prose: RefObject<HTMLElement | null>;
}) {
  /** Saves the place you are looking at, even when no audio is playing. */
  function remember(next: ReadingAnchor) {
    setAnchor(next);
    const old = readSaved<Progress | null>("progress." + book.id, null);
    writeSaved("progress." + book.id, {
      ...old,
      chapter: p.chapter,
      time: p.time,
      page: p.page,
      reading: next,
      updated: Date.now(),
    });
  }
  /** Turning a page by hand switches "Follow audio" off, so the narrator does not pull you back. */
  function turn(direction: number) {
    setFollow(false);
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    if (mode === "pdf") {
      p.setPage(clamp(p.page + direction, 1, pdfPageCount));
      return;
    }
    const next = pageIndex + direction;
    if (next >= 0 && next < pages.length)
      remember(readingAnchorAt(pages, next, readingChapter));
    else {
      const target = adjacentListeningChapter(
        book.chapters,
        readingChapter,
        direction < 0 ? -1 : 1,
      );
      if (target === null) return;
      const segs = book.chapters[target].segments,
        last = Math.max(0, segs.length - 1);
      remember({
        chapter: target,
        segment: direction < 0 ? last : 0,
        offset:
          direction < 0 ? Math.max(0, (segs[last]?.text.length || 1) - 1) : 0,
      });
    }
  }

  const first = visible?.fragments[0];
  function bookmark() {
    if (mode === "pdf" || !first) {
      addMark();
      return;
    }
    const seg = chapter.segments[first.segment];
    addMark({
      chapter: readingChapter,
      time: seg.start,
      page: seg.page,
      text: first.text,
      reading: readingAnchorAt(pages, pageIndex, readingChapter),
    } as Partial<Bookmark>);
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        document.querySelector("dialog[open]") ||
        (e.target as HTMLElement).closest(
          "input,textarea,select,[contenteditable=true]",
        )
      )
        return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        turn(e.key === "ArrowRight" ? 1 : -1);
      }
      if (e.key.toLowerCase() === "b" && !e.ctrlKey && !e.metaKey) bookmark();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  function chooseSurface(surface: ReadingAppearance["surface"]) {
    setAppearance((a) => ({ ...a, surface }));
    onTheme(surface === "night" ? "night" : "paper");
  }
  /** Converts the text you selected into positions in the original book, so a highlight survives a change of font size. */
  function captureSelection() {
    const s = window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount || !prose.current) {
      setSelection(null);
      return;
    }
    const range = s.getRangeAt(0);
    if (
      !prose.current.contains(range.startContainer) ||
      !prose.current.contains(range.endContainer)
    )
      return;
    const part = (node: Node, offset: number) => {
      const el = (
        node.nodeType === Node.ELEMENT_NODE
          ? (node as Element)
          : node.parentElement
      )?.closest<HTMLElement>("[data-fragment]");
      if (!el) return null;
      const r = document.createRange();
      r.selectNodeContents(el);
      r.setEnd(node, offset);
      return {
        segment: Number(el.dataset.segment),
        offset: el.dataset.offsets
          ? JSON.parse(el.dataset.offsets)[r.toString().length]
          : Number(el.dataset.start) + r.toString().length,
      };
    };
    const start = part(range.startContainer, range.startOffset),
      end = part(range.endContainer, range.endOffset);
    const quote = s.toString().trim();
    if (!start || !end || !quote || quote.length > 2000) {
      setSelection(null);
      return;
    }
    const seg = chapter.segments[start.segment];
    setFollow(false);
    setSelection({
      quote,
      chapter: readingChapter,
      page: seg.page,
      time: seg.start,
      segment: start.segment,
      offset: start.offset,
      endSegment: end.segment,
      endOffset: end.offset,
    });
  }

  return {
    chooseSurface,
    first,
    bookmark,
    captureSelection,
    turn,
  };
}
