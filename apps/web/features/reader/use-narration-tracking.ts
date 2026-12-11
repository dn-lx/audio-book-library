// Keeps track of the word being spoken and moves the page along with it.
import { useEffect, useRef, useState } from "react";
import {
  readingPageAt,
  narrationOffset,
  activeWord,
  segmentAt,
  type ReadingAnchor,
  ReadingPage,
  Chapter,
  Book,
} from "@audio-book-library/core";
import type { ReadingNavigation } from "../../lib/playback";
import type { Dispatch, SetStateAction } from "react";
import type { ReadingLocation } from "./types";

export function useNarrationTracking({
  p,
  audioChapter,
  request,
  readingChapter,
  pages,
  setAnchor,
  setFollow,
  book,
  onReadingPosition,
  follow,
  anchor,
  mode,
}: {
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
  audioChapter: Chapter;
  request: (ReadingNavigation & { id: number; bookId: string }) | null;
  readingChapter: number;
  pages: ReadingPage[];
  setAnchor: Dispatch<SetStateAction<ReadingAnchor>>;
  setFollow: Dispatch<SetStateAction<boolean>>;
  book: Book;
  onReadingPosition: (location: ReadingLocation) => void;
  follow: boolean;
  anchor: ReadingAnchor;
  mode: "text" | "pdf";
}) {
  const [, setWordClock] = useState(p.time);
  useEffect(() => {
    let frame = 0,
      previous = "";
    const sample = () => {
      const time = p.clock(),
        index = segmentAt(audioChapter.segments, time),
        cue = activeWord(audioChapter.segments[index], time);
      const key = index + ":" + (cue?.from ?? "gap");
      if (key !== previous) {
        previous = key;
        setWordClock(time);
      }
      if (p.playing) frame = requestAnimationFrame(sample);
    };
    if (p.playing) sample();
    else setWordClock(p.time);
    return () => cancelAnimationFrame(frame);
  }, [
    p.playing,
    p.chapter,
    p.clock,
    p.playing ? null : p.time,
    audioChapter,
    request?.id,
  ]);
  const trackingTime = p.loading || !p.playing ? p.time : p.clock();
  const trackingIndex = segmentAt(audioChapter.segments, trackingTime);
  const activeIndex =
    audioChapter.audio && readingChapter === p.chapter ? trackingIndex : -1;
  const spoken = audioChapter.segments[trackingIndex];
  const currentWord =
    readingChapter === p.chapter ? activeWord(spoken, trackingTime) : null;
  const spokenOffset = narrationOffset(spoken, trackingTime);
  const narratorPage = readingPageAt(
    pages,
    Math.max(0, trackingIndex),
    spokenOffset,
  );
  const pendingFollow = useRef<ReadingAnchor | null>(
    request?.preserve ? request.anchor : null,
  );
  useEffect(() => {
    if (!request) return;
    pendingFollow.current = request.preserve ? request.anchor : null;
    setAnchor(request.anchor);
    setFollow(request.follow);
  }, [request?.id, book.id]);
  useEffect(() => {
    onReadingPosition({
      bookId: book.id,
      anchor:
        follow && !pendingFollow.current
          ? {
              chapter: p.chapter,
              segment: Math.max(0, trackingIndex),
              offset: spokenOffset,
            }
          : anchor,
      follow,
      mode,
    });
  }, [
    book.id,
    anchor,
    follow,
    mode,
    p.chapter,
    trackingIndex,
    spokenOffset,
    onReadingPosition,
  ]);
  useEffect(() => {
    if (follow && !p.loading && book.timing !== "audio-only") {
      const pending = pendingFollow.current;
      if (
        pending &&
        pending.chapter === p.chapter &&
        pending.segment === trackingIndex &&
        spokenOffset < pending.offset
      )
        return;
      pendingFollow.current = null;
      setAnchor({
        chapter: p.chapter,
        segment: Math.max(0, trackingIndex),
        offset: spokenOffset,
      });
      const page = spoken?.page || audioChapter.firstPage || 1;
      if (p.page !== page) p.setPage(page);
    }
  }, [
    p.chapter,
    trackingIndex,
    narratorPage,
    book.timing,
    follow,
    request?.id,
    p.loading,
    pendingFollow.current ? spokenOffset : undefined,
  ]);

  return {
    currentWord,
    trackingIndex,
    pendingFollow,
    activeIndex,
  };
}
