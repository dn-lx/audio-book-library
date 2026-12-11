"use client";

// The reader's notes: write, edit, delete and jump back to the passage.
import { type Book } from "@audio-book-library/core";
import { type ReaderNote } from "@audio-book-library/core";
import Modal from "../../components/modal";
import { ReadingNavigation } from "../../lib/playback";
import { type AnnotationDraft } from "../reader/book-reader";
import type { Dispatch, SetStateAction } from "react";

export function NotesDialog({
  setModal,
  setEditingNote,
  setNoteText,
  setNoteDraft,
  p,
  editingNote,
  noteText,
  noteDraft,
  notes,
  writeSaved,
  notify,
  setNotes,
  books,
  open,
  readSaved,
  setReaderKey,
}: {
  setModal: Dispatch<SetStateAction<string>>;
  setEditingNote: Dispatch<SetStateAction<ReaderNote | null>>;
  setNoteText: Dispatch<SetStateAction<string>>;
  setNoteDraft: Dispatch<SetStateAction<AnnotationDraft | null>>;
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
  editingNote: ReaderNote | null;
  noteText: string;
  noteDraft: AnnotationDraft | null;
  notes: ReaderNote[];
  writeSaved: (key: string, value: unknown, silent?: boolean) => boolean;
  notify: (text: string) => void;
  setNotes: Dispatch<SetStateAction<ReaderNote[]>>;
  books: Book[];
  open: (book: Book, autoplay?: boolean) => void;
  readSaved: <T>(key: string, fallback: T) => T;
  setReaderKey: Dispatch<SetStateAction<number>>;
}) {
  return (
    <Modal
      title="Your notes"
      onClose={() => {
        setModal("");
        setEditingNote(null);
        setNoteText("");
        setNoteDraft(null);
      }}
      wide
    >
      <p className="quiet-note">A thought to keep, just for you.</p>
      {(p.book || editingNote) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!noteText.trim()) return;
            const n: ReaderNote = editingNote
              ? { ...editingNote, body: noteText.trim() }
              : {
                  id: crypto.randomUUID(),
                  bookId: p.book!.id,
                  chapter: p.chapter,
                  page: p.page,
                  time: p.time,
                  body: noteText.trim(),
                  created: Date.now(),
                  ...(noteDraft || {}),
                  kind: "note",
                };
            const next = [n, ...notes.filter((x) => x.id !== n.id)];
            if (!writeSaved("notes", next)) {
              notify("Your note could not be saved. Your text is still here.");
              return;
            }
            setNotes(next);
            setNoteText("");
            setEditingNote(null);
            setNoteDraft(null);
            notify("Your thought has been saved.");
          }}
          className="note-form"
        >
          {typeof (noteDraft?.quote || editingNote?.quote) === "string" &&
            (noteDraft?.quote || editingNote?.quote) && (
              <blockquote className="note-quotation">
                {noteDraft?.quote || editingNote?.quote}
              </blockquote>
            )}
          <label>
            {editingNote ? "Edit your note" : `A note on page ${p.page}`}
            <textarea
              aria-label="Your note"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              maxLength={10000}
              required
              rows={4}
            />
          </label>
          <button
            className="primary-button"
            type="submit"
            disabled={!noteText.trim()}
          >
            Save note
          </button>
          {!noteText.trim() && (
            <p className="quiet-note">Write something to save a note.</p>
          )}
          {editingNote && (
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                setEditingNote(null);
                setNoteText("");
              }}
            >
              Cancel editing
            </button>
          )}
        </form>
      )}
      <div className="notes-list">
        {notes.length ? (
          notes.map((n) => (
            <article className="note-card" key={n.id}>
              <small>
                {books.find((b) => b.id === n.bookId)?.title || "Your book"} ·
                Page {n.page}
              </small>
              {typeof n.quote === "string" &&
                n.quote &&
                n.kind !== "highlight" && (
                  <blockquote className="note-quotation">{n.quote}</blockquote>
                )}
              {n.kind === "highlight" && (
                <span className="note-kind">HIGHLIGHT</span>
              )}
              <p>{n.body}</p>
              <div>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    const b = books.find((b) => b.id === n.bookId);
                    if (b) {
                      open(b);
                      p.load(n.chapter, n.time, false, b);
                      p.setPage(n.page);
                      if (n.segment !== undefined) {
                        writeSaved("view." + n.bookId, "text");
                        writeSaved("follow." + n.bookId, false);
                        writeSaved("progress." + n.bookId, {
                          ...readSaved("progress." + n.bookId, {}),
                          chapter: n.chapter,
                          time: n.time,
                          page: n.page,
                          reading: {
                            chapter: n.chapter,
                            segment: n.segment,
                            offset: n.offset || 0,
                          },
                          updated: Date.now(),
                        });
                      }
                      setReaderKey((k) => k + 1);
                      setModal("");
                    }
                  }}
                >
                  Open page
                </button>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => {
                    setEditingNote(n);
                    setNoteText(n.body);
                  }}
                >
                  Edit note
                </button>
                <button
                  type="button"
                  className="danger-button"
                  onClick={() => {
                    const next = notes.filter((x) => x.id !== n.id);
                    writeSaved("notes", next);
                    setNotes(next);
                  }}
                >
                  Delete note
                </button>
              </div>
            </article>
          ))
        ) : (
          <p className="quiet-note">
            {p.book || editingNote
              ? "No notes yet. Your first one will appear here."
              : "Open a book and save your first thought here."}
          </p>
        )}
      </div>
    </Modal>
  );
}
