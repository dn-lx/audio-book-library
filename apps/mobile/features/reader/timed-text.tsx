// The text page, wired to playback, notes and the reading place.
import { AudioStatus, AudioPlayer } from "expo-audio";
import {
  type Progress,
  type ReadingAnchor,
  type ReadingSelection,
} from "@audio-book-library/core";
import BookText from "../../book-text";
import type { ReaderNote } from "@audio-book-library/core";
import type { Entry } from "../../types";
import type { Dispatch, SetStateAction, RefObject } from "react";

export function TimedText({
  entry,
  chapter,
  status,
  follow,
  setFollow,
  theme,
  setTheme,
  store,
  readingAnchors,
  progress,
  notes,
  setPage,
  setMode,
  load,
  seek,
  player,
  page,
  setProgress,
  pending,
  isGuest,
  setSheet,
  setNoteDraft,
  setNoteText,
  setEditingNote,
  setNotes,
  setToast,
}: {
  entry: Entry;
  chapter: number;
  status: AudioStatus;
  follow: boolean;
  setFollow: Dispatch<SetStateAction<boolean>>;
  theme: string;
  setTheme: Dispatch<SetStateAction<string>>;
  store: (key: string, value: unknown) => Promise<boolean>;
  readingAnchors: RefObject<Record<string, ReadingAnchor>>;
  progress: Record<string, Progress>;
  notes: ReaderNote[];
  setPage: Dispatch<SetStateAction<number>>;
  setMode: Dispatch<SetStateAction<"text" | "pdf">>;
  load: (
    i: number,
    t?: number,
    play?: boolean,
    e?: Entry | undefined,
    preserveReading?: boolean,
  ) => void;
  seek: (t: number) => void;
  player: AudioPlayer;
  page: number;
  setProgress: Dispatch<SetStateAction<Record<string, Progress>>>;
  pending: RefObject<{
    time: number;
    play: boolean;
    duration: number;
    token: number;
    playerId: string;
  } | null>;
  isGuest: boolean;
  setSheet: Dispatch<SetStateAction<string>>;
  setNoteDraft: Dispatch<SetStateAction<ReadingSelection | null>>;
  setNoteText: Dispatch<SetStateAction<string>>;
  setEditingNote: Dispatch<SetStateAction<ReaderNote | null>>;
  setNotes: Dispatch<SetStateAction<ReaderNote[]>>;
  setToast: Dispatch<SetStateAction<string>>;
}) {
  return (
    <BookText
      book={entry.book}
      chapter={chapter}
      time={status.currentTime}
      follow={follow}
      onFollow={setFollow}
      theme={theme}
      onTheme={(t) => {
        setTheme(t);
        void store("theme", t);
      }}
      initialAnchor={
        readingAnchors.current[entry.book.id] ||
        progress[entry.book.id]?.reading
      }
      notes={notes}
      onNoText={(sourcePage) => {
        setFollow(false);
        setPage(sourcePage);
        setMode("pdf");
      }}
      onListen={(target, t) => {
        if (target !== chapter) load(target, t, true);
        else {
          seek(t);
          player.play();
        }
        setFollow(true);
      }}
      onAnchor={(a) => {
        readingAnchors.current[entry.book.id] = a;
        if (!follow)
          setPage(
            entry.book.chapters[a.chapter]?.segments[a.segment]?.page || page,
          );
        setProgress((old) => {
          const previous = old[entry.book.id] || {
            chapter,
            time: pending.current?.time ?? status.currentTime,
            page,
            updated: Date.now(),
          };
          const next = {
            ...old,
            [entry.book.id]: {
              ...previous,
              reading: a,
              updated: Date.now(),
            },
          };
          void store("progress", next);
          return next;
        });
      }}
      onAnnotate={(draft, kind) => {
        if (isGuest) {
          setSheet("join");
          return;
        }
        if (kind === "note") {
          setNoteDraft(draft);
          setNoteText("");
          setEditingNote(null);
          setSheet(isGuest ? "join" : "notes");
          return;
        }
        const highlight: ReaderNote = {
          id:
            Date.now().toString(36) + "-" + Math.random().toString(36).slice(2),
          bookId: entry.book.id,
          body: draft.quote,
          created: Date.now(),
          kind,
          ...draft,
        };
        const next = [highlight, ...notes];
        void store("notes", next).then((ok) => {
          if (ok) {
            setNotes(next);
            setToast("A sentence to keep. Highlight saved.");
          }
        });
      }}
    />
  );
}
