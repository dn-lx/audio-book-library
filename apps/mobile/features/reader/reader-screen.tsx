// The open book: title, text or PDF page, and page buttons.
import {
  Animated,
  Pressable,
  Text,
  View,
  FilterFunction,
  DimensionValue,
  CursorValue,
  BoxShadowValue,
} from "react-native";
import { EdgeInsets } from "react-native-safe-area-context";
import { AudioStatus, AudioPlayer } from "expo-audio";
import {
  type Progress,
  type ReadingAnchor,
  type ReadingSelection,
} from "@audio-book-library/core";
import NativePdf from "../../native-pdf";
import type { Chapter, ReaderNote } from "@audio-book-library/core";
import type { Entry } from "../../types";
import { Button } from "../../components/button";
import { ChapterRail } from "./chapter-rail";
import { TimedText } from "./timed-text";
import type { RefObject, Dispatch, SetStateAction } from "react";
import type { Colors } from "../../look";
import type { Styles } from "../../styles";

export function ReaderScreen({
  s,
  fade,
  entry,
  insets,
  rail,
  chapter,
  readingAnchors,
  load,
  status,
  setReadingKey,
  progress,
  mode,
  setMode,
  bookmark,
  colors,
  page,
  updatePageCount,
  readingKey,
  follow,
  setFollow,
  theme,
  setTheme,
  store,
  notes,
  setPage,
  seek,
  player,
  setProgress,
  pending,
  isGuest,
  setSheet,
  setNoteDraft,
  setNoteText,
  setEditingNote,
  setNotes,
  setToast,
  turn,
  ch,
}: {
  s: Styles;
  fade: Animated.Value;
  entry: Entry;
  insets: EdgeInsets;
  rail: boolean;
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
  progress: Record<string, Progress>;
  mode: "text" | "pdf";
  setMode: Dispatch<SetStateAction<"text" | "pdf">>;
  bookmark: () => void;
  colors: Colors;
  page: number;
  updatePageCount: (n: number) => void;
  readingKey: number;
  follow: boolean;
  setFollow: Dispatch<SetStateAction<boolean>>;
  theme: string;
  setTheme: Dispatch<SetStateAction<string>>;
  store: (key: string, value: unknown) => Promise<boolean>;
  notes: ReaderNote[];
  setPage: Dispatch<SetStateAction<number>>;
  seek: (t: number) => void;
  player: AudioPlayer;
  setProgress: Dispatch<SetStateAction<Record<string, Progress>>>;
  pending: RefObject<{
    time: number;
    play: boolean;
    duration: number;
    token: number;
    playerId: string;
  } | null>;
  isGuest: boolean;
  setSheet: Dispatch<SetStateAction<string>>;
  setNoteDraft: Dispatch<SetStateAction<ReadingSelection | null>>;
  setNoteText: Dispatch<SetStateAction<string>>;
  setEditingNote: Dispatch<SetStateAction<ReaderNote | null>>;
  setNotes: Dispatch<SetStateAction<ReaderNote[]>>;
  setToast: Dispatch<SetStateAction<string>>;
  turn: (p: number) => void;
  ch: Chapter;
}) {
  return (
    <Animated.View
      style={[
        s.reader,
        { opacity: fade, paddingBottom: entry ? 157 + insets.bottom : 0 },
        rail && { flexDirection: "row" },
      ]}
    >
      {rail && (
        <ChapterRail
          s={s}
          entry={entry}
          chapter={chapter}
          readingAnchors={readingAnchors}
          load={load}
          status={status}
          setReadingKey={setReadingKey}
        />
      )}
      <View style={{ flex: 1 }}>
        <View style={s.readerTop}>
          <Text style={s.eyebrow}>
            {String(
              (progress[entry.book.id]?.reading?.chapter ?? chapter) + 1,
            ).padStart(2, "0")}{" "}
            / {String(entry.book.chapters.length).padStart(2, "0")} CHAPTERS
          </Text>
          <Text style={s.readerTitle}>{entry.book.title}</Text>
          <Text style={s.small}>
            {entry.book.title} · {entry.book.author}
          </Text>
        </View>
        <View style={s.toolbar}>
          <View style={s.segmented}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: mode === "text" }}
              style={[s.segment, mode === "text" && s.segmentOn]}
              onPress={() => setMode("text")}
            >
              <Text style={s.segmentLabel}>Reading</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: mode === "pdf" }}
              style={[s.segment, mode === "pdf" && s.segmentOn]}
              onPress={() => setMode("pdf")}
            >
              <Text style={s.segmentLabel}>Original PDF</Text>
            </Pressable>
          </View>
          <View style={s.row}>
            <Button
              icon="bookmark"
              label="Bookmark this moment"
              styles={s}
              onPress={bookmark}
            />
          </View>
        </View>
        <View style={s.pageWrap}>
          {mode === "pdf" ? (
            <NativePdf
              key={entry.book.id}
              colors={colors}
              source={entry.pdf}
              page={page}
              onCount={updatePageCount}
            />
          ) : entry.book.chapters.some((c) => c.segments.length) ? (
            <TimedText
              key={entry.book.id + ":" + readingKey}
              entry={entry}
              chapter={chapter}
              status={status}
              follow={follow}
              setFollow={setFollow}
              theme={theme}
              setTheme={setTheme}
              store={store}
              readingAnchors={readingAnchors}
              progress={progress}
              notes={notes}
              setPage={setPage}
              setMode={setMode}
              load={load}
              seek={seek}
              player={player}
              page={page}
              setProgress={setProgress}
              pending={pending}
              isGuest={isGuest}
              setSheet={setSheet}
              setNoteDraft={setNoteDraft}
              setNoteText={setNoteText}
              setEditingNote={setEditingNote}
              setNotes={setNotes}
              setToast={setToast}
            />
          ) : (
            <View style={s.empty}>
              <Text style={s.description}>
                This book has no timed transcript. Read the original PDF and
                turn the pages at your own pace.
              </Text>
              <Pressable style={s.primary} onPress={() => setMode("pdf")}>
                <Text style={s.primaryText}>Open original PDF</Text>
              </Pressable>
            </View>
          )}
        </View>
        {mode === "pdf" && (
          <View style={s.pageNav}>
            <Button
              icon="chevron-left"
              label="Previous PDF page"
              styles={s}
              disabled={page <= 1}
              onPress={() => turn(page - 1)}
            />
            <Text style={s.small}>
              Page {page} of {entry.book.pageCount}
            </Text>
            <Button
              icon="chevron-right"
              label="Next PDF page"
              styles={s}
              disabled={page >= entry.book.pageCount}
              onPress={() => turn(page + 1)}
            />
            {ch.segments.length > 0 && (
              <Pressable
                style={[s.follow, follow && s.followOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: follow }}
                onPress={() => setFollow(!follow)}
              >
                <Text
                  style={[
                    s.small,
                    { color: follow ? colors.accent : colors.muted },
                  ]}
                >
                  {follow ? "● Follow audio" : "Follow audio"}
                </Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </Animated.View>
  );
}
