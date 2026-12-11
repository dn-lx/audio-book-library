// The chapter list of the open book.
import {
  FlatList,
  Pressable,
  Text,
  View,
  FilterFunction,
  DimensionValue,
  CursorValue,
  BoxShadowValue,
} from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { AudioStatus } from "expo-audio";
import { listeningLength } from "@audio-book-library/core";
import type { Entry } from "../../types";
import type { Dispatch, SetStateAction } from "react";
import type { Colors } from "../../look";
import type { Styles } from "../../styles";

export function ChaptersSheet({
  entry,
  s,
  chapter,
  load,
  status,
  setReading,
  setSheet,
  colors,
}: {
  entry: Entry;
  s: Styles;
  chapter: number;
  load: (
    i: number,
    t?: number,
    play?: boolean,
    e?: Entry | undefined,
    preserveReading?: boolean,
  ) => void;
  status: AudioStatus;
  setReading: Dispatch<SetStateAction<boolean>>;
  setSheet: Dispatch<SetStateAction<string>>;
  colors: Colors;
}) {
  return (
    <FlatList
      data={entry.book.chapters}
      keyExtractor={(_, i) => String(i)}
      renderItem={({ item, index: i }) => (
        <Pressable
          style={[s.chapterRow, chapter === i && s.chapterSelected]}
          onPress={() => {
            load(i, 0, status.playing);
            setReading(true);
            setSheet("");
          }}
        >
          <Text style={s.chapterNo}>{String(i + 1).padStart(2, "0")}</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.chapterText}>{item.title}</Text>
            <Text style={s.small}>{listeningLength(item.duration)}</Text>
          </View>
          <Feather
            name={chapter === i ? "volume-2" : "chevron-right"}
            size={17}
            color={colors.accent}
          />
        </Pressable>
      )}
    />
  );
}
