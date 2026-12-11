"use client";

// The page shown while a book is open: chapter list and reader.
import { motion } from "motion/react";
import { type Book, type Bookmark } from "@audio-book-library/core";
import { type ReaderNote } from "@audio-book-library/core";
import { ReadingNavigation } from "../../lib/playback";
import Reader, {
  type AnnotationDraft,
  type ReadingLocation,
} from "../reader/book-reader";
import type { Dispatch, SetStateAction, JSX } from "react";

export function ReadingView({
  look,
  wide,
  fullscreen,
  p,
  writeSaved,
  setReaderKey,
  readerKey,
  narrow,
  libraryMenu,
  voiceChoices,
  openModal,
  reportReadingPosition,
  addMark,
  notes,
  theme,
  setTheme,
  isGuest,
  setNoteDraft,
  setEditingNote,
  setNoteText,
  notify,
  setNotes,
  offline,
  offlineBusy,
  offlineIds,
}: {
  look: "shelf" | "room" | "studio";
  wide: boolean;
  fullscreen: {
    active: boolean;
    notice: string;
    enterOnBookOpen: () => Promise<void>;
    exit: () => Promise<void>;
    toggle: () => Promise<void>;
  };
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
  writeSaved: (key: string, value: unknown, silent?: boolean) => boolean;
  setReaderKey: Dispatch<SetStateAction<number>>;
  readerKey: number;
  narrow: boolean;
  libraryMenu: JSX.Element;
  voiceChoices: false | JSX.Element;
  openModal: (name: string) => void;
  reportReadingPosition: (location: ReadingLocation) => void;
  addMark: (location?: Partial<Bookmark> | undefined) => void;
  notes: ReaderNote[];
  theme: string;
  setTheme: Dispatch<SetStateAction<string>>;
  isGuest: boolean;
  setNoteDraft: Dispatch<SetStateAction<AnnotationDraft | null>>;
  setEditingNote: Dispatch<SetStateAction<ReaderNote | null>>;
  setNoteText: Dispatch<SetStateAction<string>>;
  notify: (text: string) => void;
  setNotes: Dispatch<SetStateAction<ReaderNote[]>>;
  offline: (b: Book) => Promise<void>;
  offlineBusy: string;
  offlineIds: string[];
}) {
  return (
    <motion.main
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -5 }}
      transition={{ duration: 0.2 }}
      className="reader-main"
    >
      {look === "shelf" &&
        wide &&
        !fullscreen.active &&
        p.book!.chapters.length > 1 && (
          <nav className="chapter-rail" aria-label="Chapter list">
            <strong>{p.book!.title}</strong>
            {p.book!.chapters.map((ch, i) => (
              <button
                key={i}
                aria-current={i === p.chapter ? "true" : undefined}
                onClick={() => {
                  writeSaved("follow." + p.book!.id, true);
                  p.load(i, 0, p.playing);
                  setReaderKey((k) => k + 1);
                }}
              >
                {ch.title}
              </button>
            ))}
          </nav>
        )}
      <Reader
        key={p.book!.id + readerKey}
        p={p}
        fullscreen={fullscreen}
        libraryMenu={narrow && fullscreen.active ? libraryMenu : null}
        voiceChoices={voiceChoices}
        onVoiceMenu={(open) => openModal(open ? "voices" : "")}
        onReadingPosition={reportReadingPosition}
        addMark={addMark}
        notes={notes}
        theme={theme}
        onTheme={setTheme}
        onAnnotate={(draft, kind) => {
          if (isGuest) {
            openModal("join");
            return;
          }
          if (kind === "note") {
            setNoteDraft(draft);
            setEditingNote(null);
            setNoteText("");
            openModal("notes");
            return;
          }
          const highlight: ReaderNote = {
            id: crypto.randomUUID(),
            bookId: p.book!.id,
            body: draft.quote,
            created: Date.now(),
            kind,
            ...draft,
          };
          const next = [highlight, ...notes];
          if (!writeSaved("notes", next)) {
            notify("Your highlight could not be saved. Please try again.");
            return;
          }
          setNotes(next);
          notify("A sentence to keep. Highlight saved.");
        }}
        offline={() => offline(p.book!)}
        offlineLabel={
          (isGuest ? "Sign in to save offline" : "") ||
          offlineBusy ||
          (offlineIds.includes(p.book!.id)
            ? "Remove offline copy"
            : "Save offline")
        }
        isOffline={offlineIds.includes(p.book!.id)}
      />
    </motion.main>
  );
}
