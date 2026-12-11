// One book on the shelf: cover, details, progress and removing it.
import {
  Alert,
  Pressable,
  Text,
  View,
  FilterFunction,
  DimensionValue,
  CursorValue,
  BoxShadowValue,
} from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { AudioPlayer } from "expo-audio";
import * as FS from "expo-file-system/legacy";
import { type Progress, clamp, listeningLength } from "@audio-book-library/core";
import type { Book } from "@audio-book-library/core";
import type { Entry } from "../../types";
import { Button } from "../../components/button";
import type { Colors } from "../../look";
import type { RefObject, Dispatch, SetStateAction } from "react";
import type { Styles } from "../../styles";

export function BookCard({
  b,
  s,
  look,
  width,
  columns,
  libraryWidth,
  studio,
  open,
  e,
  shelf,
  tone,
  p,
  percent,
  colors,
  books,
  store,
  current,
  player,
  pending,
  loadToken,
  setEntry,
  setReading,
  setBooks,
  storageId,
  setToast,
}: {
  b: Book;
  s: Styles;
  look: "shelf" | "room" | "studio";
  width: number;
  columns: number;
  libraryWidth: number;
  studio: boolean;
  open: (e: Entry) => void;
  e: Entry;
  shelf: boolean;
  tone: {
    background:
      | "#2743e0"
      | "#ffb4a2"
      | "#c6f26a"
      | "#f2a65a"
      | "#14532d"
      | "#ffd84d"
      | "#7fd1c4"
      | "#b9a7ff";
    ink: "#ffffff" | "#101418" | "#3a0d05" | "#2e2400";
  } | null;
  p: Progress;
  percent: number;
  colors: Colors;
  books: Entry[];
  store: (key: string, value: unknown) => Promise<boolean>;
  current: RefObject<{ entry: Entry | null; chapter: number }>;
  player: AudioPlayer;
  pending: RefObject<{
    time: number;
    play: boolean;
    duration: number;
    token: number;
    playerId: string;
  } | null>;
  loadToken: RefObject<number>;
  setEntry: Dispatch<SetStateAction<Entry | null>>;
  setReading: Dispatch<SetStateAction<boolean>>;
  setBooks: Dispatch<SetStateAction<Entry[]>>;
  storageId: string;
  setToast: Dispatch<SetStateAction<string>>;
}) {
  return (
    <View
      style={[
        s.feature,
        look === "room" && width > 700 && { flexDirection: "row", gap: 32 },
        columns > 1 && {
          width: Math.floor((libraryWidth - 24 * (columns - 1)) / columns),
        },
        studio && width >= 768 && { gap: 20, padding: 16 },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${b.title}`}
        onPress={() => open(e)}
        style={[
          s.coverStage,
          look === "room" && width > 700 && { width: 280 },
          shelf && width >= 768 && { height: 340 },
          studio && width >= 768 && { width: 132, height: 176 },
        ]}
      >
        {tone ? (
          <View
            style={[
              s.toneCover,
              { backgroundColor: tone.background },
              studio && width >= 768 && { padding: 14 },
            ]}
          >
            <Text
              numberOfLines={shelf ? 4 : 5}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              style={[
                s.toneName,
                { color: tone.ink },
                studio &&
                  width >= 768 && {
                    fontSize: 19,
                    lineHeight: 23,
                  },
              ]}
            >
              {b.title}
            </Text>
            {shelf && (
              <Text style={[s.toneAuthor, { color: tone.ink }]}>
                {b.author}
              </Text>
            )}
          </View>
        ) : (
          <View style={s.bookCover}>
            <Text style={s.coverAuthor}>{b.author.toUpperCase()}</Text>
            <Text style={s.coverTitle}>{b.title}</Text>
            <View style={s.coverLine} />
            <Text style={s.coverSubtitle}>
              {b.subtitle || "A little time, a good book."}
            </Text>
            <Text style={s.coverFoot}>READ & LISTEN</Text>
          </View>
        )}
      </Pressable>
      <View style={s.bookInfo}>
        {look === "room" && (
          <Text style={s.eyebrow}>
            {b.local ? "YOUR PERSONAL LIBRARY" : "A PRACTICE IN POSSIBILITY"}
          </Text>
        )}
        <Text style={s.bookTitle}>{b.title}</Text>
        <Text style={s.author}>by {b.author}</Text>
        <Text numberOfLines={studio ? 2 : undefined} style={s.description}>
          {b.description ||
            "Some pages are better with a little company. Read and listen at your own pace."}
        </Text>
        <View style={s.facts}>
          <Text style={s.small}>{b.pageCount} pages</Text>
          <Text style={s.small}>{listeningLength(b.duration)}</Text>
          <Text style={s.small}>{b.chapters.length} chapters</Text>
        </View>
        {p && (
          <View style={s.progressBlock}>
            <View style={s.spaceBetween}>
              <Text style={s.small}>Your place is waiting</Text>
              <Text style={s.small}>{percent}%</Text>
            </View>
            <View style={s.progressTrack}>
              <View
                style={[
                  s.progressFill,
                  { width: `${clamp(percent, 0, 100)}%` },
                ]}
              />
            </View>
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [s.primary, pressed && s.pressed]}
          onPress={() => open(e)}
        >
          <Text style={s.primaryText}>
            {p ? "Continue reading" : "Open book"}
          </Text>
          <Feather name="arrow-right" size={18} color={colors.onAccent} />
        </Pressable>
        {b.local && (
          <Button
            icon="trash-2"
            label={`Remove ${b.title}`}
            styles={s}
            onPress={() =>
              Alert.alert(
                "Remove this book?",
                "Its imported files will be removed from this device.",
                [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Remove",
                    style: "destructive",
                    onPress: async () => {
                      const next = books.filter((x) => x.book.id !== b.id);
                      if (
                        !(await store(
                          "books",
                          next.filter((x) => x.book.local),
                        ))
                      )
                        return;
                      if (current.current.entry?.book.id === b.id) {
                        player.pause();
                        pending.current = null;
                        loadToken.current++;
                        current.current = {
                          entry: null,
                          chapter: 0,
                        };
                        setEntry(null);
                        setReading(false);
                      }
                      setBooks(next);
                      await FS.deleteAsync(
                        FS.documentDirectory +
                          `reader-${storageId}/books/` +
                          b.id +
                          "/",
                        { idempotent: true },
                      ).catch(() =>
                        setToast(
                          "Book removed. Some files could not be cleared.",
                        ),
                      );
                    },
                  },
                ],
              )
            }
          />
        )}
        <Text style={s.voice}>{b.voice || "Your audio · your pace"}</Text>
      </View>
    </View>
  );
}
