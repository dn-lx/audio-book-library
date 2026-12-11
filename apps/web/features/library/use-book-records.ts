// Safe, one-at-a-time edits of the books stored on this device.
import { useRef } from "react";
import { type Book, type Progress, switchProgress } from "@audio-book-library/core";
import { materialize, type StoredBook } from "../../lib/storage";
import { ReadingNavigation } from "../../lib/playback";
import { blobUrls } from "./book-files";
import type { RefObject, Dispatch, SetStateAction } from "react";

export function useBookRecords({
  books,
  p,
  recordQueue,
  accountId,
  getLocalBooks,
  putLocalBook,
  setVersions,
  objects,
  readSaved,
  writeSaved,
  setBooks,
  setReaderKey,
}: {
  books: Book[];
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
  recordQueue: RefObject<Promise<unknown>>;
  accountId: RefObject<string | undefined>;
  getLocalBooks: () => Promise<StoredBook[]>;
  putLocalBook: (book: StoredBook) => Promise<IDBValidKey>;
  setVersions: Dispatch<SetStateAction<Record<string, StoredBook>>>;
  objects: RefObject<string[]>;
  readSaved: <T>(key: string, fallback: T) => T;
  writeSaved: (key: string, value: unknown, silent?: boolean) => boolean;
  setBooks: Dispatch<SetStateAction<Book[]>>;
  setReaderKey: Dispatch<SetStateAction<number>>;
}) {
  const booksRef = useRef(books);
  booksRef.current = books;
  const playerRef = useRef(p);
  playerRef.current = p;
  /** Edits of stored books run one after another, so two versions never overwrite each other. */
  function inOrder<T>(work: () => Promise<T>) {
    const run = recordQueue.current.then(work);
    recordQueue.current = run.catch(() => {});
    return run;
  }
  /** The only safe way to edit a stored book. The owner check stops a late edit landing in another account. */
  function changeRecord(
    bookId: string,
    change: (record: StoredBook) => StoredBook,
  ) {
    const owner = accountId.current;
    return inOrder(async () => {
      const current = (await getLocalBooks()).find((r) => r.book.id === bookId);
      if (!current || accountId.current !== owner) return;
      const updated = change(current);
      if (updated === current) return;
      await putLocalBook(updated);
      if (accountId.current !== owner) return;
      setVersions((v) => ({ ...v, [bookId]: updated }));
      if (updated.audio !== current.audio) showRecord(current, updated);
    });
  }
  /** Puts a changed recording on the shelf and in the player, keeping the reading place. */
  function showRecord(previous: StoredBook, updated: StoredBook) {
    const id = updated.book.id,
      player = playerRef.current;
    const loaded =
      player.book?.local && player.book.id === id ? player.book : null;
    const shown = booksRef.current.find((b) => b.local && b.id === id);
    const next = materialize(updated);
    objects.current.push(...blobUrls(next));
    if (loaded) player.close(); // Saves the current place and stops the old audio.
    const saved = readSaved<Progress | null>("progress." + id, null);
    if (saved)
      writeSaved("progress." + id, {
        ...switchProgress(saved, previous.book, updated.book),
        updated: Date.now(),
      });
    setBooks((bs) => bs.map((b) => (b.local && b.id === id ? next : b)));
    if (loaded) {
      player.open(next);
      setReaderKey((k) => k + 1);
    }
    const old = new Set([shown, loaded].flatMap((b) => (b ? blobUrls(b) : [])));
    old.forEach((u) => URL.revokeObjectURL(u));
    objects.current = objects.current.filter((u) => !old.has(u));
  }

  return {
    changeRecord,
    booksRef,
    playerRef,
    inOrder,
  };
}
