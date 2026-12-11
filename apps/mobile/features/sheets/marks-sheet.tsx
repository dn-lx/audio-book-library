// The saved bookmarks of the open book.
import {
  Pressable,
  ScrollView,
  Text,
  View,
  FilterFunction,
  DimensionValue,
  CursorValue,
  BoxShadowValue,
} from "react-native";
import { type Bookmark, type ReadingAnchor, formatTime } from "@audio-book-library/core";
import { Colors } from "../../look";
import type { Entry } from "../../types";
import { Button } from "../../components/button";
import type { RefObject, Dispatch, SetStateAction } from "react";
import type { Styles } from "../../styles";

export function MarksSheet({
  marks,
  entry,
  s,
  readingAnchors,
  load,
  setReadingKey,
  setPage,
  setFollow,
  setMode,
  setReading,
  setSheet,
  setMarks,
  store,
}: {
  marks: Bookmark[];
  entry: Entry | null;
  s: Styles;
  readingAnchors: RefObject<Record<string, ReadingAnchor>>;
  load: (
    i: number,
    t?: number,
    play?: boolean,
    e?: Entry | undefined,
    preserveReading?: boolean,
  ) => void;
  setReadingKey: Dispatch<SetStateAction<number>>;
  setPage: Dispatch<SetStateAction<number>>;
  setFollow: Dispatch<SetStateAction<boolean>>;
  setMode: Dispatch<SetStateAction<"text" | "pdf">>;
  setReading: Dispatch<SetStateAction<boolean>>;
  setSheet: Dispatch<SetStateAction<string>>;
  setMarks: Dispatch<SetStateAction<Bookmark[]>>;
  store: (key: string, value: unknown) => Promise<boolean>;
}) {
  return (
    <ScrollView>
      {marks.filter((m) => m.bookId === entry?.book.id).length ? (
        marks
          .filter((m) => m.bookId === entry?.book.id)
          .map((m) => (
            <View key={m.id} style={s.bookmarkRow}>
              <Pressable
                style={{ flex: 1 }}
                onPress={() => {
                  if (m.reading) readingAnchors.current[m.bookId] = m.reading;
                  load(m.chapter, m.time, false);
                  setReadingKey((k) => k + 1);
                  setPage(m.page);
                  setFollow(false);
                  setMode(m.reading ? "text" : "pdf");
                  setReading(true);
                  setSheet("");
                }}
              >
                <Text style={s.markText}>{m.text.slice(0, 140)}</Text>
                <Text style={s.small}>
                  Page {m.page} · {formatTime(m.time)}
                </Text>
              </Pressable>
              <Button
                icon="x"
                label="Remove bookmark"
                styles={s}
                onPress={() => {
                  const next = marks.filter((x) => x.id !== m.id);
                  setMarks(next);
                  store("marks", next);
                }}
              />
            </View>
          ))
      ) : (
        <Text style={s.description}>
          Save a thought you want to return to with the bookmark button.
        </Text>
      )}
    </ScrollView>
  );
}
