// Adding a bookmark, and the keyboard shortcuts of this screen.
import { useCallback, useEffect } from "react";
import { type Book, type Bookmark, segmentAt } from "@audio-book-library/core";
import { ReadingNavigation } from "../../lib/playback";
import type { Dispatch, SetStateAction } from "react";

export function useBookmarks({
  isGuest,
  openModal,
  p,
  bookmarks,
  writeSaved,
  notify,
  setBookmarks,
  reading,
}: {
  isGuest: boolean;
  openModal: (name: string) => void;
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
  bookmarks: Bookmark[];
  writeSaved: (key: string, value: unknown, silent?: boolean) => boolean;
  notify: (text: string) => void;
  setBookmarks: Dispatch<SetStateAction<Bookmark[]>>;
  reading: boolean;
}) {
  const addMark = useCallback(
    (location?: Partial<Bookmark>) => {
      if (isGuest) {
        openModal("join");
        return;
      }
      if (!p.book) return;
      const ch = p.book.chapters[p.chapter],
        seg = ch.segments[segmentAt(ch.segments, p.time)];
      const mark: Bookmark = {
        id: crypto.randomUUID(),
        bookId: p.book.id,
        chapter: p.chapter,
        time: p.time,
        page: p.page,
        text: seg?.text || ch.title,
        created: Date.now(),
        ...location,
      };
      const next = [mark, ...bookmarks];
      if (!writeSaved("bookmarks", next)) {
        notify("Your bookmark could not be saved. Please try again.");
        return;
      }
      setBookmarks(next);
      notify("A little bookmark, right here.");
    },
    [p.book, p.chapter, p.time, p.page, bookmarks, notify],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (
        el.closest(
          'input,textarea,select,button,[contenteditable="true"],dialog',
        )
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        openModal("search");
        return;
      }
      if (!reading || !p.book) return;
      if (e.code === "Space") {
        e.preventDefault();
        p.toggle();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [reading, p.book, p.toggle, p.skip, addMark]);

  return {
    addMark,
  };
}
