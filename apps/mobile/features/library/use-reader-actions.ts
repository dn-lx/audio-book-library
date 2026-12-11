// What the buttons do: open, play, skip, bookmark, sleep timer and speed.
import { useEffect } from "react";
import { AppState } from "react-native";
import { AudioStatus, AudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import {
  type Bookmark,
  type Progress,
  type ReadingAnchor,
  clamp,
  adjacentListeningChapter,
  firstListeningChapter,
  skipListeningPosition,
} from "@audio-book-library/core";
import type { Chapter, Segment } from "@audio-book-library/core";
import type { Entry } from "../../types";
import type { RefObject, Dispatch, SetStateAction } from "react";

export function useReaderActions({
  progress,
  loadRef,
  setPage,
  setFollow,
  setMode,
  setReadingKey,
  setReading,
  entry,
  setLoadError,
  status,
  player,
  ch,
  chapter,
  isGuest,
  setSheet,
  mode,
  readingAnchors,
  page,
  active,
  marks,
  setMarks,
  store,
  setToast,
  sleepDeadline,
  setSleep,
  setRate,
  setEntry,
  setBooks,
}: {
  progress: Record<string, Progress>;
  loadRef: RefObject<
    (
      i: number,
      t?: number | undefined,
      play?: boolean | undefined,
      e?: Entry | undefined,
      preserveReading?: boolean | undefined,
    ) => void
  >;
  setPage: Dispatch<SetStateAction<number>>;
  setFollow: Dispatch<SetStateAction<boolean>>;
  setMode: Dispatch<SetStateAction<"text" | "pdf">>;
  setReadingKey: Dispatch<SetStateAction<number>>;
  setReading: Dispatch<SetStateAction<boolean>>;
  entry: Entry | null;
  setLoadError: Dispatch<SetStateAction<string>>;
  status: AudioStatus;
  player: AudioPlayer;
  ch: Chapter | undefined;
  chapter: number;
  isGuest: boolean;
  setSheet: Dispatch<SetStateAction<string>>;
  mode: "text" | "pdf";
  readingAnchors: RefObject<Record<string, ReadingAnchor>>;
  page: number;
  active: Segment | undefined;
  marks: Bookmark[];
  setMarks: Dispatch<SetStateAction<Bookmark[]>>;
  store: (key: string, value: unknown) => Promise<boolean>;
  setToast: Dispatch<SetStateAction<string>>;
  sleepDeadline: RefObject<number>;
  setSleep: Dispatch<SetStateAction<number>>;
  setRate: Dispatch<SetStateAction<number>>;
  setEntry: Dispatch<SetStateAction<Entry | null>>;
  setBooks: Dispatch<SetStateAction<Entry[]>>;
}) {
  function open(e: Entry) {
    const p = progress[e.book.id];
    loadRef.current(
      p?.chapter ?? firstListeningChapter(e.book.chapters),
      p?.time || 0,
      false,
      e,
    );
    if (
      p?.page &&
      (p.view === "pdf" || !e.book.chapters[p.chapter || 0].segments.length)
    ) {
      setPage(clamp(p.page, 1, e.book.pageCount));
      setFollow(false);
      setMode("pdf");
    }
    if (p?.reading && p.view !== "pdf") setFollow(false);
    setReadingKey((k) => k + 1);
    setReading(true);
    Haptics.selectionAsync().catch(() => {});
  }
  function toggle() {
    if (!entry) return;
    setLoadError("");
    try {
      if (status.playing) player.pause();
      else player.play();
    } catch {
      setLoadError("Playback could not start. Please reopen the chapter.");
    }
  }
  function seek(t: number) {
    player
      .seekTo(clamp(t, 0, status.duration || ch?.duration || 1e9))
      .catch(() => setLoadError("The audio is still loading."));
  }
  function skip(seconds: number) {
    if (!entry) return;
    const target = skipListeningPosition(
      entry.book.chapters,
      chapter,
      status.currentTime,
      seconds,
    );
    if (target.chapter === chapter) seek(target.time);
    else loadRef.current(target.chapter, target.time, status.playing);
  }
  function stepChapter(direction: 1 | -1) {
    if (!entry) return;
    const next = adjacentListeningChapter(
      entry.book.chapters,
      chapter,
      direction,
    );
    if (next !== null) loadRef.current(next, 0, status.playing);
  }
  function bookmark() {
    if (isGuest) {
      setSheet("join");
      return;
    }
    if (!entry || !ch) return;
    const readingAnchor =
      mode === "text" ? readingAnchors.current[entry.book.id] : undefined;
    const readingSegment = readingAnchor
      ? entry.book.chapters[readingAnchor.chapter]?.segments[
          readingAnchor.segment
        ]
      : undefined;
    const m: Bookmark = {
        id: String(Date.now()),
        bookId: entry.book.id,
        chapter: readingAnchor?.chapter ?? chapter,
        time: readingSegment?.start ?? status.currentTime,
        page: readingSegment?.page ?? page,
        text: readingSegment?.text || active?.text || ch.title,
        reading: readingAnchor,
        created: Date.now(),
      },
      next = [m, ...marks];
    setMarks(next);
    store("marks", next);
    setToast("A little bookmark, right here.");
    Haptics.selectionAsync().catch(() => {});
  }
  useEffect(() => {
    const check = () => {
      if (!sleepDeadline.current) return;
      const left = Math.max(
        0,
        Math.ceil((sleepDeadline.current - Date.now()) / 1000),
      );
      setSleep(left);
      if (!left) {
        sleepDeadline.current = 0;
        player.pause();
        setToast("Sleep timer finished. Your place is saved.");
      }
    };
    const timer = setInterval(check, 1000),
      sub = AppState.addEventListener("change", check);
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [player]);
  function setSleepTimer(minutes: number) {
    sleepDeadline.current = minutes ? Date.now() + minutes * 60000 : 0;
    setSleep(minutes * 60);
    setSheet("");
  }
  function changeRate(v: number) {
    setRate(v);
    player.setPlaybackRate(v);
    store("rate", v);
    setSheet("");
  }
  function turn(p: number) {
    setFollow(false);
    setMode("pdf");
    setPage(clamp(p, 1, entry?.book.pageCount || 1));
  }
  function updatePageCount(n: number) {
    if (!entry || entry.book.pageCount === n) return;
    const next = { ...entry, book: { ...entry.book, pageCount: n } };
    setEntry(next);
    setBooks((old) => {
      const list = old.map((e) => (e.book.id === next.book.id ? next : e));
      store(
        "books",
        list.filter((e) => e.book.local),
      );
      return list;
    });
  }

  return {
    open,
    bookmark,
    updatePageCount,
    seek,
    turn,
    stepChapter,
    skip,
    toggle,
    setSleepTimer,
    changeRate,
  };
}
