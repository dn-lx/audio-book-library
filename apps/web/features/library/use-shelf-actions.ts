// Saving a book for offline use and removing an imported book.
import { type Book } from "@audio-book-library/core";
import { ReadingNavigation } from "../../lib/playback";
import type { Dispatch, SetStateAction } from "react";

export function useShelfActions({
  isGuest,
  openModal,
  notify,
  setOfflineBusy,
  cacheName,
  offlineIds,
  setOfflineIds,
  inOrder,
  deleteLocalBook,
  p,
  showLibrary,
  setBooks,
}: {
  isGuest: boolean;
  openModal: (name: string) => void;
  notify: (text: string) => void;
  setOfflineBusy: Dispatch<SetStateAction<string>>;
  cacheName: string;
  offlineIds: string[];
  setOfflineIds: Dispatch<SetStateAction<string[]>>;
  inOrder: <T>(work: () => Promise<T>) => Promise<T>;
  deleteLocalBook: (id: string) => Promise<undefined>;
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
  showLibrary: () => void;
  setBooks: Dispatch<SetStateAction<Book[]>>;
}) {
  /** Saves every file of a book in the browser cache (or removes it) so it can be read without internet. */
  async function offline(b: Book) {
    if (isGuest) {
      openModal("join");
      return;
    }
    if (b.local) {
      notify("Imported books are already saved on this device.");
      return;
    }
    if (!("caches" in window)) {
      notify(
        "Offline storage needs a supported browser and a secure connection.",
      );
      return;
    }
    setOfflineBusy("Starting…");
    const added: string[] = [];
    let downloadCache: Cache | null = null;
    try {
      const cache = await caches.open(cacheName);
      downloadCache = cache;
      if (offlineIds.includes(b.id)) {
        const keys = await cache.keys();
        await Promise.all(
          keys
            .filter((k) =>
              new URL(k.url).pathname.startsWith(`/books/${b.id}/`),
            )
            .map((k) => cache.delete(k)),
        );
        setOfflineIds((x) => x.filter((v) => v !== b.id));
        notify("Offline copy removed. Your bookmarks are kept.");
        return;
      }
      const urls = [
        `/books/${b.id}/book.json`,
        b.pdf,
        ...(b.cover ? [b.cover] : []),
        ...b.chapters.map((c) => c.audio),
      ];
      for (let i = 0; i < urls.length; i++) {
        setOfflineBusy(`Saving ${i + 1} of ${urls.length}`);
        const response = await fetch(urls[i]);
        if (
          !response.ok ||
          response.redirected ||
          response.headers.get("content-type")?.includes("text/html")
        )
          throw new Error("A book file could not be saved.");
        if (!(await cache.match(urls[i]))) added.push(urls[i]);
        await cache.put(urls[i], response);
      }
      const library = await fetch("/library.json");
      if (library.ok) await cache.put("/library.json", library);
      await cache.put(`/books/${b.id}/.complete`, new Response("ready"));
      setOfflineIds((x) => [...x, b.id]);
      notify("The whole book is saved for offline reading and listening.");
    } catch {
      if (downloadCache)
        await Promise.all(added.map((url) => downloadCache!.delete(url)));
      notify(
        "Offline saving could not finish. Check your connection or available storage and retry.",
      );
    } finally {
      setOfflineBusy("");
    }
  }
  async function removeBook(b: Book) {
    if (
      !confirm(`Remove “${b.title}” and its imported files from this device?`)
    )
      return;
    try {
      await inOrder(() => deleteLocalBook(b.id));
      if (p.book?.id === b.id) {
        p.close();
        showLibrary();
      }
      setBooks((x) => x.filter((v) => v.id !== b.id));
      URL.revokeObjectURL(b.pdf);
      b.chapters.forEach((c) => URL.revokeObjectURL(c.audio));
      notify("Book removed from this device.");
    } catch {
      notify("The book could not be removed. Please try again.");
    }
  }

  return {
    offline,
    removeBook,
  };
}
