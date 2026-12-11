"use client";

// The cover of a book.

import { useState } from "react";
import { type Book } from "@audio-book-library/core";

/** Cover image URL for a book, or undefined after it fails; resets when the book or URL changes. */
export function useCoverImage(book: Book) {
  const key = book.cover ? `${book.id}\n${book.cover}` : "";
  const [failed, setFailed] = useState("");
  return {
    src: key && failed !== key ? book.cover : undefined,
    onError: () => setFailed(key),
  };
}

export function Cover({
  book,
  small = false,
}: {
  book: Book;
  small?: boolean;
}) {
  const image = useCoverImage(book);
  if (image.src)
    return (
      <div className={`book-cover has-image ${small ? "small" : ""}`}>
        <img
          className="cover-image"
          src={image.src}
          alt="Book cover"
          onError={image.onError}
        />
      </div>
    );
  const tone =
    book.coverTone ??
    [...book.id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 4;
  return (
    <div
      className={`book-cover ${small ? "small" : ""}`}
      data-tone={tone}
      aria-label={`${book.title} cover`}
    >
      <div className="cover-spine" />
      <span className="cover-eyebrow">{book.author.toUpperCase()}</span>
      <div className="cover-name">{book.title}</div>
      <div className="cover-rule" />
      <span className="cover-subtitle">
        {book.subtitle || "A little time, a good book."}
      </span>
      <span className="cover-edition">{book.author}</span>
    </div>
  );
}
