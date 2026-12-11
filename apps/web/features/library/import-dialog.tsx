"use client";

// Adding your own book, then showing or opening it.
import { type Book } from "@audio-book-library/core";
import AddBookWizard from "../../components/add-book-wizard";
import type { Dispatch, SetStateAction, RefObject } from "react";

export function ImportDialog({
  setModal,
  objects,
  setBooks,
  setJobRefresh,
  showLibrary,
  open,
  notify,
}: {
  setModal: Dispatch<SetStateAction<string>>;
  objects: RefObject<string[]>;
  setBooks: Dispatch<SetStateAction<Book[]>>;
  setJobRefresh: Dispatch<SetStateAction<number>>;
  showLibrary: () => void;
  open: (book: Book, autoplay?: boolean) => void;
  notify: (text: string) => void;
}) {
  return (
    <AddBookWizard
      onClose={() => setModal("")}
      onImported={(b, generating, stay) => {
        objects.current.push(
          b.pdf,
          ...(b.cover ? [b.cover] : []),
          ...b.chapters.map((c) => c.audio),
        );
        setBooks((x) => [...x.filter((book) => book.id !== b.id), b]);
        if (!stay) setModal("");
        if (generating) {
          setJobRefresh((n) => n + 1);
          showLibrary();
        } else
          open(
            b,
            b.chapters.some((c) => !!c.audio),
          );
        notify("Your book is on the shelf.");
      }}
    />
  );
}
