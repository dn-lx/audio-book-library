// Loads the saved reading appearance and saves it again when it changes.
import { useEffect } from "react";
import { readingAppearance, ReadingAppearance } from "@audio-book-library/core";
import type { Dispatch, SetStateAction } from "react";

export function useReadingAppearance({
  read,
  setAppearance,
  setLoaded,
  loaded,
  store,
  appearance,
}: {
  read: <T>(key: string, fallback: T) => Promise<T>;
  setAppearance: Dispatch<SetStateAction<ReadingAppearance>>;
  setLoaded: Dispatch<SetStateAction<boolean>>;
  loaded: boolean;
  store: (key: string, value: unknown) => Promise<boolean>;
  appearance: ReadingAppearance;
}) {
  useEffect(() => {
    let alive = true;
    read("reading.appearance", null).then((v) => {
      if (alive) {
        setAppearance(readingAppearance(v));
        setLoaded(true);
      }
    });
    return () => {
      alive = false;
    };
  }, [read]);
  useEffect(() => {
    if (loaded) void store("reading.appearance", appearance);
  }, [appearance, loaded]);
}
