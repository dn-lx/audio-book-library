// The values the player keeps between renders without redrawing the screen.
import React, { useRef } from "react";
import { Animated, ScrollView } from "react-native";
import type { Entry } from "../../types";

export function usePlayerRefs() {
  const fade = useRef(new Animated.Value(1)).current,
    scroll = useRef<React.ComponentRef<typeof ScrollView>>(null),
    paragraphY = useRef<Record<number, number>>({}),
    lastSaved = useRef(0),
    sleepDeadline = useRef(0),
    pending = useRef<{
      time: number;
      play: boolean;
      duration: number;
      token: number;
      playerId: string;
    } | null>(null),
    current = useRef<{ entry: Entry | null; chapter: number }>({
      entry: null,
      chapter: 0,
    }),
    loadToken = useRef(0),
    loadRef = useRef<
      (
        i: number,
        t?: number,
        play?: boolean,
        e?: Entry,
        preserveReading?: boolean,
      ) => void
    >(() => {});

  return {
    current,
    pending,
    lastSaved,
    paragraphY,
    loadToken,
    fade,
    loadRef,
    scroll,
    sleepDeadline,
  };
}
