// First load: books, theme, saved bookmarks, install prompt and offline copies.
import { useEffect } from "react";
import { type Book, type Bookmark } from "@audio-book-library/core";
import { sharedCatalog } from "../../lib/shared-library";
import type { Dispatch, SetStateAction, RefObject } from "react";

export function useLibraryStartup({
  sharedNext,
  sharedBusy,
  setSharedBusy,
  setBooks,
  setSharedNext,
  notify,
  loadBooks,
  setTheme,
  readSaved,
  setBookmarks,
  prompt,
  setInstalled,
  isGuest,
  cacheName,
  setOfflineIds,
  objects,
  theme,
  writeSaved,
}: {
  sharedNext: string | null;
  sharedBusy: boolean;
  setSharedBusy: Dispatch<SetStateAction<boolean>>;
  setBooks: Dispatch<SetStateAction<Book[]>>;
  setSharedNext: Dispatch<SetStateAction<string | null>>;
  notify: (text: string) => void;
  loadBooks: () => Promise<void>;
  setTheme: Dispatch<SetStateAction<string>>;
  readSaved: <T>(key: string, fallback: T) => T;
  setBookmarks: Dispatch<SetStateAction<Bookmark[]>>;
  prompt: RefObject<(Event & { prompt: () => Promise<void> }) | null>;
  setInstalled: Dispatch<SetStateAction<boolean>>;
  isGuest: boolean;
  cacheName: string;
  setOfflineIds: Dispatch<SetStateAction<string[]>>;
  objects: RefObject<string[]>;
  theme: string;
  writeSaved: (key: string, value: unknown, silent?: boolean) => boolean;
}) {
  async function moreSharedBooks() {
    if (!sharedNext || sharedBusy) return;
    setSharedBusy(true);
    try {
      const data = await sharedCatalog(sharedNext);
      setBooks((bs) => [
        ...bs,
        ...data.books.filter((b) => !bs.some((x) => x.id === b.id)),
      ]);
      setSharedNext(data.next);
    } catch {
      notify("More books could not load. Please retry.");
    } finally {
      setSharedBusy(false);
    }
  }
  useEffect(() => {
    loadBooks();
    setTheme(readSaved("theme", "paper"));
    setBookmarks(readSaved("bookmarks", []));
    const handler = (e: Event) => {
      e.preventDefault();
      prompt.current = e as Event & { prompt: () => Promise<void> };
      setInstalled(false);
    };
    window.addEventListener("beforeinstallprompt", handler);
    if (matchMedia("(display-mode: standalone)").matches) setInstalled(true);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (!isGuest && "caches" in window)
      caches
        .open(cacheName)
        .then(async (cache) => {
          const keys = await cache.keys();
          setOfflineIds([
            ...new Set(
              keys
                .filter((k) => new URL(k.url).pathname.endsWith("/.complete"))
                .map((k) => /\/books\/([^/]+)\//.exec(k.url)?.[1])
                .filter(Boolean) as string[],
            ),
          ]);
        })
        .catch(() => {});
    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      objects.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [loadBooks]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    writeSaved("theme", theme);
  }, [theme]);

  return {
    moreSharedBooks,
  };
}
