// Lock-screen and headset buttons: play, pause, skip and seek.
import { useEffect } from "react";
import { type Book, adjacentListeningChapter } from "@audio-book-library/core";
import type { RefObject } from "react";
import type { ReadingNavigation } from "../../lib/playback";

export function useMediaSession({
  audio,
  skip,
  current,
  ci,
  loadRef,
  seek,
}: {
  audio: RefObject<HTMLAudioElement | null>;
  skip: (seconds: number) => void;
  current: RefObject<Book | null>;
  ci: RefObject<number>;
  loadRef: RefObject<
    (
      i: number,
      t?: number | undefined,
      play?: boolean | undefined,
      b?: Book | undefined,
      reading?: ReadingNavigation | undefined,
    ) => void
  >;
  seek: (t: number) => void;
}) {
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const handlers: Partial<
      Record<MediaSessionAction, MediaSessionActionHandler>
    > = {
      play: () => {
        audio.current?.play().catch(() => {});
      },
      pause: () => audio.current?.pause(),
      seekbackward: () => skip(-10),
      seekforward: () => skip(10),
      previoustrack: () => {
        const b = current.current,
          previous = b && adjacentListeningChapter(b.chapters, ci.current, -1);
        if (previous !== null && previous !== undefined)
          loadRef.current(previous, 0, true);
      },
      nexttrack: () => {
        const b = current.current;
        const next = b && adjacentListeningChapter(b.chapters, ci.current, 1);
        if (next !== null && next !== undefined) loadRef.current(next, 0, true);
      },
      seekto: (d) => {
        if (d.seekTime !== undefined) seek(d.seekTime);
      },
    };
    Object.entries(handlers).forEach(([k, v]) => {
      try {
        navigator.mediaSession.setActionHandler(k as MediaSessionAction, v!);
      } catch {}
    });
    return () =>
      Object.keys(handlers).forEach((k) => {
        try {
          navigator.mediaSession.setActionHandler(
            k as MediaSessionAction,
            null,
          );
        } catch {}
      });
  }, [seek, skip]);
}
