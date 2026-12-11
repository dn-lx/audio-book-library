// The audio player at the bottom of the screen.
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  FilterFunction,
  DimensionValue,
  CursorValue,
  BoxShadowValue,
} from "react-native";
import { EdgeInsets } from "react-native-safe-area-context";
import Feather from "@expo/vector-icons/Feather";
import Slider from "@react-native-community/slider";
import { AudioStatus } from "expo-audio";
import { formatTime, adjacentListeningChapter } from "@audio-book-library/core";
import type { Chapter } from "@audio-book-library/core";
import type { Entry } from "../../types";
import { Button } from "../../components/button";
import type { Dispatch, SetStateAction } from "react";
import type { Colors } from "../../look";
import type { Styles } from "../../styles";

export function PlayerBar({
  s,
  insets,
  setReading,
  entry,
  ch,
  setSheet,
  rate,
  sleep,
  loadError,
  load,
  chapter,
  status,
  stepChapter,
  skip,
  colors,
  toggle,
  seek,
}: {
  s: Styles;
  insets: EdgeInsets;
  setReading: Dispatch<SetStateAction<boolean>>;
  entry: Entry;
  ch: Chapter;
  setSheet: Dispatch<SetStateAction<string>>;
  rate: number;
  sleep: number;
  loadError: string;
  load: (
    i: number,
    t?: number,
    play?: boolean,
    e?: Entry | undefined,
    preserveReading?: boolean,
  ) => void;
  chapter: number;
  status: AudioStatus;
  stepChapter: (direction: 1 | -1) => void;
  skip: (seconds: number) => void;
  colors: Colors;
  toggle: () => void;
  seek: (t: number) => void;
}) {
  return (
    <View style={[s.player, { paddingBottom: insets.bottom + 9 }]}>
      <View style={s.playerTop}>
        <Pressable style={{ flex: 1 }} onPress={() => setReading(true)}>
          <Text numberOfLines={1} style={s.playerTitle}>
            {entry.book.title}
          </Text>
          <Text numberOfLines={1} style={s.small}>
            {ch.title}
          </Text>
        </Pressable>
        <Pressable
          style={s.rateButton}
          accessibilityLabel="Playback speed"
          onPress={() => setSheet("rate")}
        >
          <Text style={s.rateText}>{rate}×</Text>
        </Pressable>
        <Button
          icon="clock"
          label={sleep ? `Sleep timer ${formatTime(sleep)}` : "Sleep timer"}
          styles={s}
          active={sleep > 0}
          onPress={() => setSheet("sleep")}
        />
        <Button
          icon="bookmark"
          label="Saved bookmarks"
          styles={s}
          onPress={() => setSheet("marks")}
        />
      </View>
      {loadError ? (
        <Pressable onPress={() => load(chapter, status.currentTime, true)}>
          <Text style={s.errorText}>{loadError}</Text>
        </Pressable>
      ) : null}
      <View style={s.playerControls}>
        <Button
          icon="skip-back"
          label="Previous chapter"
          styles={s}
          disabled={
            adjacentListeningChapter(entry.book.chapters, chapter, -1) === null
          }
          onPress={() => stepChapter(-1)}
        />
        <Pressable
          style={s.skip}
          accessibilityRole="button"
          accessibilityLabel="Back 10 seconds"
          onPress={() => skip(-10)}
        >
          <Feather name="rotate-ccw" size={25} color={colors.muted} />
          <Text style={s.skipNumber}>10s</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            status.playing ? "Pause narration" : "Play narration"
          }
          onPress={toggle}
          style={s.bigPlay}
        >
          {status.isBuffering ? (
            <ActivityIndicator color={colors.onAccent} />
          ) : (
            <Feather
              name={status.playing ? "pause" : "play"}
              size={23}
              color={colors.onAccent}
            />
          )}
        </Pressable>
        <Pressable
          style={s.skip}
          accessibilityRole="button"
          accessibilityLabel="Forward 10 seconds"
          onPress={() => skip(10)}
        >
          <Feather name="rotate-cw" size={25} color={colors.muted} />
          <Text style={s.skipNumber}>10s</Text>
        </Pressable>
        <Button
          icon="skip-forward"
          label="Next chapter"
          styles={s}
          disabled={
            adjacentListeningChapter(entry.book.chapters, chapter, 1) === null
          }
          onPress={() => stepChapter(1)}
        />
      </View>
      <View style={s.seekRow}>
        <Text style={s.time}>{formatTime(status.currentTime)}</Text>
        <Slider
          accessibilityLabel="Chapter playback position"
          style={{ flex: 1, height: 22 }}
          minimumValue={0}
          maximumValue={status.duration || ch.duration || 1}
          value={status.currentTime}
          minimumTrackTintColor={colors.accent}
          maximumTrackTintColor={colors.line}
          thumbTintColor={colors.accent}
          onSlidingComplete={seek}
        />
        <Text style={s.time}>{formatTime(status.duration || ch.duration)}</Text>
      </View>
    </View>
  );
}
