// The chapter list beside the page on wide screens.
import {
  Pressable,
  ScrollView,
  Text,
  FilterFunction,
  DimensionValue,
  CursorValue,
  BoxShadowValue,
} from "react-native";
import { AudioStatus } from "expo-audio";
import { type ReadingAnchor } from "@audio-book-library/core";
import { Colors } from "../../look";
import type { Entry } from "../../types";
import type { RefObject, Dispatch, SetStateAction } from "react";
import type { Styles } from "../../styles";

export function ChapterRail({
  s,
  entry,
  chapter,
  readingAnchors,
  load,
  status,
  setReadingKey,
}: {
  s: Styles;
  entry: Entry;
  chapter: number;
  readingAnchors: RefObject<Record<string, ReadingAnchor>>;
  load: (
    i: number,
    t?: number,
    play?: boolean,
    e?: Entry | undefined,
    preserveReading?: boolean,
  ) => void;
  status: AudioStatus;
  setReadingKey: Dispatch<SetStateAction<number>>;
}) {
  return (
    <ScrollView
      accessibilityLabel="Chapter list"
      style={s.rail}
      contentContainerStyle={{ gap: 4, paddingVertical: 16 }}
    >
      <Text style={s.railTitle}>{entry.book.title}</Text>
      {entry.book.chapters.map((item, i) => (
        <Pressable
          key={i}
          accessibilityRole="button"
          accessibilityState={{ selected: chapter === i }}
          style={[s.railRow, chapter === i && s.chapterSelected]}
          onPress={() => {
            readingAnchors.current[entry.book.id] = {
              chapter: i,
              segment: 0,
              offset: 0,
            };
            load(i, 0, status.playing);
            setReadingKey((k) => k + 1);
          }}
        >
          <Text style={[s.railText, chapter === i && s.railTextOn]}>
            {item.title}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
