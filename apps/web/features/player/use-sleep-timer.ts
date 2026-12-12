// Pauses playback after the chosen number of minutes.
import { useEffect, useCallback } from "react";
import type { RefObject, Dispatch, SetStateAction } from "react";

export function useSleepTimer({
  deadline,
  setSleep,
  notify,
  audio,
}: {
  deadline: RefObject<number>;
  setSleep: Dispatch<SetStateAction<number>>;
  notify: (s: string) => void;
  audio: RefObject<HTMLAudioElement | null>;
}) {
  const setSleepTimer = useCallback(
    (minutes: number) => {
      deadline.current = minutes ? Date.now() + minutes * 60000 : 0;
      setSleep(minutes * 60);
      if (minutes) notify(`Playback will pause in ${minutes} minutes.`);
    },
    [notify],
  );
  useEffect(() => {
    const check = () => {
      if (!deadline.current) return;
      const left = Math.max(
        0,
        Math.ceil((deadline.current - Date.now()) / 1000),
      );
      setSleep(left);
      if (!left) {
        deadline.current = 0;
        audio.current?.pause();
        notify("Sleep timer finished. Your place is saved.");
      }
    };
    const id = setInterval(check, 1000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, [notify]);

  return {
    setSleepTimer,
  };
}
