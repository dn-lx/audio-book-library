// Loading chapter audio, saving the place and following the narration.
import { useCallback, useEffect } from "react";
import {
  Animated,
  AppState,
  AccessibilityInfo,
  ScrollViewInstance,
} from "react-native";
import {
  createAudioPlayer,
  setAudioModeAsync,
  AudioStatus,
  AudioPlayer,
} from "expo-audio";
import {
  type Bookmark,
  type Progress,
  type ReadingAnchor,
  clamp,
  segmentAt,
  adjacentListeningChapter,
} from "@audio-book-library/core";
import { catalog } from "../../assets/catalog.generated";
import type { Entry } from "../../types";
import type { Dispatch, SetStateAction, RefObject } from "react";

export function usePlayback({
  entry,
  chapter,
  status,
  read,
  setBooks,
  setProgress,
  readingAnchors,
  setMarks,
  setTheme,
  setRate,
  setReady,
  setLoadError,
  setReduce,
  toast,
  setToast,
  current,
  player,
  page,
  mode,
  follow,
  store,
  pending,
  lastSaved,
  setEntry,
  setChapter,
  setPage,
  setFollow,
  paragraphY,
  setMode,
  loadToken,
  setPlayer,
  rate,
  reduce,
  fade,
  loadRef,
  scroll,
}: {
  entry: Entry | null;
  chapter: number;
  status: AudioStatus;
  read: <T>(key: string, fallback: T) => Promise<T>;
  setBooks: Dispatch<SetStateAction<Entry[]>>;
  setProgress: Dispatch<SetStateAction<Record<string, Progress>>>;
  readingAnchors: RefObject<Record<string, ReadingAnchor>>;
  setMarks: Dispatch<SetStateAction<Bookmark[]>>;
  setTheme: Dispatch<SetStateAction<string>>;
  setRate: Dispatch<SetStateAction<number>>;
  setReady: Dispatch<SetStateAction<boolean>>;
  setLoadError: Dispatch<SetStateAction<string>>;
  setReduce: Dispatch<SetStateAction<boolean>>;
  toast: string;
  setToast: Dispatch<SetStateAction<string>>;
  current: RefObject<{ entry: Entry | null; chapter: number }>;
  player: AudioPlayer;
  page: number;
  mode: "text" | "pdf";
  follow: boolean;
  store: (key: string, value: unknown) => Promise<boolean>;
  pending: RefObject<{
    time: number;
    play: boolean;
    duration: number;
    token: number;
    playerId: string;
  } | null>;
  lastSaved: RefObject<number>;
  setEntry: Dispatch<SetStateAction<Entry | null>>;
  setChapter: Dispatch<SetStateAction<number>>;
  setPage: Dispatch<SetStateAction<number>>;
  setFollow: Dispatch<SetStateAction<boolean>>;
  paragraphY: RefObject<Record<number, number>>;
  setMode: Dispatch<SetStateAction<"text" | "pdf">>;
  loadToken: RefObject<number>;
  setPlayer: Dispatch<SetStateAction<AudioPlayer>>;
  rate: number;
  reduce: boolean;
  fade: Animated.Value;
  loadRef: RefObject<
    (
      i: number,
      t?: number | undefined,
      play?: boolean | undefined,
      e?: Entry | undefined,
      preserveReading?: boolean | undefined,
    ) => void
  >;
  scroll: RefObject<ScrollViewInstance | null>;
}) {
  const ch = entry?.book.chapters[chapter],
    index = ch ? segmentAt(ch.segments, status.currentTime) : -1,
    active = ch?.segments[index];
  useEffect(() => {
    (async () => {
      const [local, p, m, t, r] = await Promise.all([
        read<Entry[]>("books", []),
        read<Record<string, Progress>>("progress", {}),
        read<Bookmark[]>("marks", []),
        read("theme", "paper"),
        read("rate", 1),
      ]);
      setBooks([...catalog, ...local]);
      setProgress(p);
      for (const [id, place] of Object.entries(p))
        if (place.reading) readingAnchors.current[id] = place.reading;
      setMarks(m);
      setTheme(t);
      setRate(r);
      setReady(true);
    })();
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: "doNotMix",
    }).catch(() =>
      setLoadError("Background audio could not be configured on this device."),
    );
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce);
    const listener = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduce,
    );
    return () => listener.remove();
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  const save = useCallback(async () => {
    const e = current.current.entry;
    if (!e) return;
    const c = current.current.chapter,
      p: Progress = {
        chapter: c,
        time: player.currentTime || 0,
        page,
        view: mode,
        follow,
        updated: Date.now(),
      };
    setProgress((old) => {
      p.reading = readingAnchors.current[e.book.id] || old[e.book.id]?.reading;
      const next = { ...old, [e.book.id]: p };
      store("progress", next);
      return next;
    });
  }, [player, page, mode, follow]);
  useEffect(() => {
    if (
      !entry ||
      !status.isLoaded ||
      status.id !== player.id ||
      pending.current
    )
      return;
    if (Date.now() - lastSaved.current > 1500) {
      lastSaved.current = Date.now();
      save();
    }
  }, [status.currentTime, status.isLoaded, entry, save]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") save();
    });
    return () => sub.remove();
  }, [save]);
  /** Switching chapter creates a fresh audio player; the wanted position is applied once it has loaded. */
  const load = useCallback(
    (i: number, t = 0, play = false, e?: Entry, preserveReading = false) => {
      const next = e || current.current.entry;
      if (!next) return;
      save();
      const c = clamp(i, 0, next.book.chapters.length - 1),
        chapterData = next.book.chapters[c];
      current.current = { entry: next, chapter: c };
      setEntry(next);
      setChapter(c);
      if (!preserveReading || follow)
        setPage(chapterData.segments[0]?.page || chapterData.firstPage || 1);
      if (!preserveReading) setFollow(true);
      setLoadError("");
      paragraphY.current = {};
      if (!preserveReading)
        setMode(chapterData.segments.length ? "text" : "pdf");
      const target = clamp(t, 0, chapterData.duration || 1e9);

      const token = ++loadToken.current;
      try {
        player.pause();
        const source = next.audio[c];
        const nextPlayer = createAudioPlayer(
          typeof source === "number" ? source : { uri: source },
          { updateInterval: 100, keepAudioSessionActive: true },
        );
        pending.current = {
          time: target,
          play,
          duration: chapterData.duration,
          token,
          playerId: nextPlayer.id,
        };
        player.setActiveForLockScreen(false);
        setPlayer(nextPlayer);
        nextPlayer.setPlaybackRate(rate);
        nextPlayer.setActiveForLockScreen(true, {
          title: chapterData.title,
          artist: next.book.author,
          albumTitle: next.book.title,
        });
      } catch {
        setLoadError("This audio file could not be opened.");
        pending.current = null;
      }
      if (!reduce && !preserveReading) {
        fade.setValue(0);
        Animated.timing(fade, {
          toValue: 1,
          duration: 240,
          useNativeDriver: true,
        }).start();
      }
      setTimeout(() => {
        if (token === loadToken.current && pending.current) {
          setLoadError("Audio is taking longer to load. Tap play to retry.");
          pending.current = null;
        }
      }, 12000);
    },
    [save, player, rate, reduce, fade, follow],
  );
  loadRef.current = load;
  useEffect(() => {
    const wait = pending.current;
    const fresh = player.currentStatus;
    if (
      !wait ||
      !fresh.isLoaded ||
      fresh.id !== wait.playerId ||
      player.id !== wait.playerId
    )
      return;
    pending.current = null;
    player
      .seekTo(wait.time)
      .then(() => {
        if (wait.token === loadToken.current && wait.play) player.play();
      })
      .catch(() => {
        if (wait.token === loadToken.current)
          setLoadError(
            "The saved audio position could not be restored. Tap play to continue.",
          );
      });
  }, [status.isLoaded, status.duration, status.id, chapter, entry, player]);
  useEffect(() => {
    if (!status.didJustFinish || pending.current || status.id !== player.id)
      return;
    const e = current.current.entry,
      c = current.current.chapter;
    const next = e && adjacentListeningChapter(e.book.chapters, c, 1);
    if (next !== null && next !== undefined)
      loadRef.current(next, 0, true, undefined, true);
    else if (e) {
      save();
      setToast("The last page. Thank you for making time.");
    }
  }, [status.didJustFinish, status.id, player, save]);
  useEffect(() => {
    if (!follow || !active) return;
    setPage(active.page);
    if (mode === "text" && paragraphY.current[index] !== undefined)
      scroll.current?.scrollTo({
        y: Math.max(0, paragraphY.current[index] - 70),
        animated: !reduce,
      });
  }, [index, follow, active, mode, reduce]);

  return {
    ch,
    active,
    save,
    load,
  };
}
