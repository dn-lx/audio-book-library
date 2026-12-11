// Opening and leaving a book, kept in step with the browser address and Back button.
import { useEffect, useState } from "react";
import { type Book } from "@audio-book-library/core";
import { addressedBook } from "./book-files";
import type { Dispatch, SetStateAction, RefObject } from "react";
import type { ReadingNavigation } from "../../lib/playback";

export function useBookHistory({
  fullscreen,
  setReading,
  setDrawer,
  setNotice,
  p,
  setTab,
  reading,
  boot,
  books,
  booksRef,
  playerRef,
}: {
  fullscreen: {
    active: boolean;
    notice: string;
    enterOnBookOpen: () => Promise<void>;
    exit: () => Promise<void>;
    toggle: () => Promise<void>;
  };
  setReading: Dispatch<SetStateAction<boolean>>;
  setDrawer: Dispatch<SetStateAction<boolean>>;
  setNotice: Dispatch<SetStateAction<string>>;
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
  setTab: Dispatch<SetStateAction<"chapters" | "marks">>;
  reading: boolean;
  boot: boolean;
  books: Book[];
  booksRef: RefObject<Book[]>;
  playerRef: RefObject<{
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
      position?: number | undefined,
      autoplay?: boolean | undefined,
      newBook?: Book | undefined,
      reading?: ReadingNavigation | undefined,
    ) => void;
    toggle: () => void;
    seek: (t: number) => void;
    skip: (seconds: number) => void;
    open: (b: Book, autoplay?: boolean | undefined) => void;
    close: () => void;
    setRate: (value: number) => void;
    setSleepTimer: (minutes: number) => void;
    pause: () => void | undefined;
    setVolume: (v: number) => void;
  }>;
}) {
  function showReader() {
    void fullscreen.enterOnBookOpen();
    setReading(true);
    setDrawer(false);
  }
  function showLibrary() {
    setNotice("");
    void fullscreen.exit();
    p.pause();
    setReading(false);
    setDrawer(false);
  }
  function open(book: Book, autoplay = false) {
    showReader();
    p.open(book, autoplay);
    setTab("chapters");
  }
  // An open book has its own history entry and address, so the browser's Back
  // returns to the shelf and a reload returns to the book.
  const [restored, setRestored] = useState(false);
  const openedId = reading ? p.book?.id : undefined;
  useEffect(() => {
    if (boot || restored) return;
    const book = books.find((b) => b.id === addressedBook());
    if (book) {
      p.open(book);
      setReading(true);
    }
    setRestored(true);
  }, [boot, restored, books]);
  useEffect(() => {
    if (!restored) return;
    if (openedId) {
      if (addressedBook() === openedId) return;
      const address = "#read=" + encodeURIComponent(openedId);
      if (history.state?.pagechimeBook)
        history.replaceState({ pagechimeBook: true }, "", address);
      else history.pushState({ pagechimeBook: true }, "", address);
    } else if (history.state?.pagechimeBook) history.back();
    else if (location.hash.startsWith("#read="))
      history.replaceState(null, "", location.pathname + location.search);
  }, [restored, openedId]);
  useEffect(() => {
    const moved = () => {
      const book = booksRef.current.find((b) => b.id === addressedBook());
      if (!book) {
        showLibrary();
        return;
      }
      if (playerRef.current.book?.id !== book.id) playerRef.current.open(book);
      setReading(true);
      setDrawer(false);
    };
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, [fullscreen.exit]);

  return {
    showLibrary,
    open,
    restored,
    showReader,
  };
}
