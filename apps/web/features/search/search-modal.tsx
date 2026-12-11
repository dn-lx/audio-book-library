"use client";

// The search dialog over all books.

import { useMemo, useState } from "react";
import { Headphones, MagnifyingGlass } from "@phosphor-icons/react";
import { type Book } from "@audio-book-library/core";
import Modal from "../../components/modal";

/** The search dialog. */
export function SearchModal({
  books,
  onClose,
  onSelect,
}: {
  books: Book[];
  onClose: () => void;
  onSelect: (b: Book, i: number, t: number) => void;
}) {
  const [q, setQ] = useState("");
  const results = useMemo(() => {
    if (q.trim().length < 2) return [];
    const found: {
      book: Book;
      chapter: number;
      time: number;
      text: string;
      page: number;
    }[] = [];
    for (const b of books)
      for (const [i, c] of b.chapters.entries())
        for (const s of c.segments)
          if (s.text.toLowerCase().includes(q.toLowerCase())) {
            found.push({
              book: b,
              chapter: i,
              time: s.start,
              text: s.text,
              page: s.page,
            });
            if (found.length >= 30) return found;
          }
    return found;
  }, [q, books]);
  return (
    <Modal title="Find a passage" onClose={onClose} wide>
      <div className="search-field">
        <MagnifyingGlass />
        <input
          autoFocus
          aria-label="Search book text"
          placeholder="A word, a thought, a little inspiration…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div className="search-results">
        {q.length < 2 ? (
          <p className="quiet-note">
            Search the narrated text in your library.
          </p>
        ) : results.length ? (
          results.map((r, i) => (
            <button key={i} onClick={() => onSelect(r.book, r.chapter, r.time)}>
              <span>
                {r.book.title} · Page {r.page}
              </span>
              <p>
                {r.text.slice(0, 240)}
                {r.text.length > 240 ? "…" : ""}
              </p>
              <Headphones size={17} />
            </button>
          ))
        ) : (
          <p className="quiet-note">No passages found. Try a different word.</p>
        )}
      </div>
    </Modal>
  );
}
