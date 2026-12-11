// Loads the shelf: books on this device, the built-in library and shared books.
import { useCallback } from "react";
import { type Book, validateBook } from "@audio-book-library/core";
import { materialize, type StoredBook } from "../../lib/storage";
import { sharedCatalog } from "../../lib/shared-library";
import type { Dispatch, SetStateAction, RefObject } from "react";

export function useLoadBooks({
  setBoot,
  setError,
  getLocalBooks,
  setVersions,
  notify,
  isGuest,
  objects,
  setSharedNext,
  setBooks,
}: {
  setBoot: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string>>;
  getLocalBooks: () => Promise<StoredBook[]>;
  setVersions: Dispatch<SetStateAction<Record<string, StoredBook>>>;
  notify: (text: string) => void;
  isGuest: boolean;
  objects: RefObject<string[]>;
  setSharedNext: Dispatch<SetStateAction<string | null>>;
  setBooks: Dispatch<SetStateAction<Book[]>>;
}) {
  const loadBooks = useCallback(async () => {
    setBoot(true);
    setError("");
    const localPromise = getLocalBooks()
      .then((records) => {
        setVersions(Object.fromEntries(records.map((r) => [r.book.id, r])));
        return records.map(materialize);
      })
      .catch(() => {
        notify("Local library storage is unavailable in this browser.");
        return [] as Book[];
      });
    const sharedPromise = sharedCatalog()
      .then((d) => ({ ...d, failed: false }))
      .catch(() => {
        notify(
          "Newly published books could not refresh. Please retry the library.",
        );
        return { books: [] as Book[], next: null, failed: true };
      });
    let entries: Book[] = [],
      onlineFailed = false,
      libraryError = "";
    try {
      const r = await fetch("/library.json", { cache: "no-store" });
      if (!r.ok) throw Error("The library could not load.");
      let data: { books: { url: string }[] };
      try {
        data = await r.json();
      } catch {
        throw Error(
          "The library returned an unreadable response. Reload Pagechime and retry.",
        );
      }
      if (!data || !Array.isArray(data.books))
        throw Error(
          "The shared library catalog is incomplete. Please retry shortly.",
        );
      const results = await Promise.allSettled(
        (data.books || []).map(async (x: { url: string }) => {
          const u = new URL(x.url, location.href);
          if (u.origin !== location.origin)
            throw Error("A library file has an invalid address.");
          const res = await fetch(u);
          if (!res.ok) throw Error("A book could not load.");
          return validateBook(await res.json());
        }),
      );
      entries = results.flatMap((r) =>
        r.status === "fulfilled" ? [r.value as Book] : [],
      );
      if (results.some((r) => r.status === "rejected")) {
        onlineFailed = true;
        notify(
          "Some books could not load. Your saved imports are still available.",
        );
      }
    } catch (error) {
      onlineFailed = true;
      libraryError =
        error instanceof Error
          ? error.message
          : "The shared library could not load.";
      notify(
        isGuest
          ? "The shared library could not load. Please retry."
          : "The online library is unavailable. Your saved imports are still available.",
      );
    }
    const locals = await localPromise;
    locals.forEach((b) =>
      objects.current.push(b.pdf, ...b.chapters.map((c) => c.audio)),
    );
    const shared = await sharedPromise;
    setSharedNext(shared.next);
    setBooks([...entries, ...shared.books, ...locals]);
    if (
      (onlineFailed || shared.failed) &&
      !entries.length &&
      !shared.books.length &&
      !locals.length
    )
      setError(
        libraryError ||
          (isGuest
            ? "Check your connection and retry the shared library."
            : "Check your connection and retry, or add a book from your device."),
      );
    setBoot(false);
  }, [notify]);

  return {
    loadBooks,
  };
}
