// The panel that slides up from the bottom; shows one sheet at a time.
import {
  Modal,
  Pressable,
  StyleSheet,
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
  type Bookmark,
  type ReadingAnchor,
  type ReadingSelection,
} from "@audio-book-library/core";
import ThemePicker from "../../theme-picker";
import type { ReaderNote, ReaderSession } from "@audio-book-library/core";
import type { Entry } from "../../types";
import { Button } from "../../components/button";
import { ImportBook } from "../import/import-book";
import { NotesSheet } from "./notes-sheet";
import { MarksSheet } from "./marks-sheet";
import { ChaptersSheet } from "./chapters-sheet";
import { SpeedSheet } from "./speed-sheet";
import { SleepSheet } from "./sleep-sheet";
import { AccountSheet } from "./account-sheet";
import type { Dispatch, SetStateAction, RefObject } from "react";
import type { Colors } from "../../look";
import type { Type } from "../../theme";
import type { Styles } from "../../styles";

export function AppSheet({
  sheet,
  reduce,
  setSheet,
  s,
  insets,
  colors,
  entry,
  chapter,
  load,
  status,
  setReading,
  marks,
  readingAnchors,
  setReadingKey,
  setPage,
  setFollow,
  setMode,
  setMarks,
  store,
  setSleepTimer,
  rate,
  changeRate,
  editingNote,
  noteDraft,
  noteText,
  setNoteText,
  type,
  page,
  player,
  notes,
  setNotes,
  setEditingNote,
  setNoteDraft,
  setToast,
  books,
  isGuest,
  requestAccount,
  session,
  syncMessage,
  keepLocalChanges,
  logout,
  storageId,
  setBooks,
}: {
  sheet: string;
  reduce: boolean;
  setSheet: Dispatch<SetStateAction<string>>;
  s: Styles;
  insets: EdgeInsets;
  colors: Colors;
  entry: Entry | null;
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
  marks: Bookmark[];
  readingAnchors: RefObject<Record<string, ReadingAnchor>>;
  setReadingKey: Dispatch<SetStateAction<number>>;
  setPage: Dispatch<SetStateAction<number>>;
  setFollow: Dispatch<SetStateAction<boolean>>;
  setMode: Dispatch<SetStateAction<"text" | "pdf">>;
  setMarks: Dispatch<SetStateAction<Bookmark[]>>;
  store: (key: string, value: unknown) => Promise<boolean>;
  setSleepTimer: (minutes: number) => void;
  rate: number;
  changeRate: (v: number) => void;
  editingNote: ReaderNote | null;
  noteDraft: ReadingSelection | null;
  noteText: string;
  setNoteText: Dispatch<SetStateAction<string>>;
  type: Type;
  page: number;
  player: AudioPlayer;
  notes: ReaderNote[];
  setNotes: Dispatch<SetStateAction<ReaderNote[]>>;
  setEditingNote: Dispatch<SetStateAction<ReaderNote | null>>;
  setNoteDraft: Dispatch<SetStateAction<ReadingSelection | null>>;
  setToast: Dispatch<SetStateAction<string>>;
  books: Entry[];
  isGuest: boolean;
  requestAccount: () => void;
  session: ReaderSession | null;
  syncMessage: string;
  keepLocalChanges: () => Promise<void>;
  logout: () => Promise<void>;
  storageId: string;
  setBooks: Dispatch<SetStateAction<Entry[]>>;
}) {
  return (
    <Modal
      visible={!!sheet}
      transparent
      animationType={reduce ? "none" : "slide"}
      onRequestClose={() => setSheet("")}
    >
      <View style={s.sheetBackdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityLabel="Close dialog"
          onPress={() => setSheet("")}
        />
        <View
          style={[
            s.sheet,
            { paddingBottom: insets.bottom + 20, maxHeight: "87%" },
          ]}
        >
          <View style={s.sheetHandle} />
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>
              {sheet === "themes"
                ? "Choose a theme"
                : sheet === "notes"
                  ? "Your notes"
                  : sheet === "account"
                    ? "Your account"
                    : sheet === "chapters"
                      ? "Contents"
                      : sheet === "marks"
                        ? "Your bookmarks"
                        : sheet === "sleep"
                          ? "A little rest"
                          : sheet === "voices"
                            ? "A voice to read with"
                            : sheet === "rate"
                              ? "Find your pace"
                              : "Make room for another book"}
            </Text>
            <Button
              icon="x"
              label="Close dialog"
              styles={s}
              onPress={() => setSheet("")}
            />
          </View>
          {sheet === "themes" && <ThemePicker colors={colors} />}
          {sheet === "account" && (
            <Pressable
              accessibilityRole="button"
              onPress={() => setSheet("themes")}
            >
              <Text style={[s.muted, { paddingVertical: 15 }]}>Themes →</Text>
            </Pressable>
          )}
          {sheet === "chapters" && entry && (
            <ChaptersSheet
              entry={entry}
              s={s}
              chapter={chapter}
              load={load}
              status={status}
              setReading={setReading}
              setSheet={setSheet}
              colors={colors}
            />
          )}{" "}
          {sheet === "marks" && (
            <MarksSheet
              marks={marks}
              entry={entry}
              s={s}
              readingAnchors={readingAnchors}
              load={load}
              setReadingKey={setReadingKey}
              setPage={setPage}
              setFollow={setFollow}
              setMode={setMode}
              setReading={setReading}
              setSheet={setSheet}
              setMarks={setMarks}
              store={store}
            />
          )}
          {sheet === "sleep" && (
            <SleepSheet s={s} setSleepTimer={setSleepTimer} />
          )}
          {sheet === "voices" && (
            <Text style={s.description}>
              {entry?.book.voice || "This book uses its supplied audio."}
            </Text>
          )}
          {sheet === "rate" && (
            <SpeedSheet
              s={s}
              rate={rate}
              changeRate={changeRate}
              colors={colors}
            />
          )}
          {sheet === "notes" && (
            <NotesSheet
              s={s}
              entry={entry}
              editingNote={editingNote}
              noteDraft={noteDraft}
              noteText={noteText}
              setNoteText={setNoteText}
              colors={colors}
              type={type}
              chapter={chapter}
              page={page}
              player={player}
              notes={notes}
              store={store}
              setNotes={setNotes}
              setEditingNote={setEditingNote}
              setNoteDraft={setNoteDraft}
              setToast={setToast}
              books={books}
              readingAnchors={readingAnchors}
              load={load}
              setReadingKey={setReadingKey}
              setPage={setPage}
              setMode={setMode}
              setFollow={setFollow}
              setReading={setReading}
              setSheet={setSheet}
            />
          )}
          {(sheet === "join" || (sheet === "account" && isGuest)) && (
            <View>
              <Text style={s.sheetTitle}>Keep your place</Text>
              <Text style={s.description}>
                Guests can read and listen. Sign in or create an account to save
                bookmarks, notes and reading progress. Your guest reading place
                lasts only for this visit. Importing your own books requires an
                account.
              </Text>
              <Pressable style={s.primary} onPress={requestAccount}>
                <Text style={s.primaryText}>Sign in or create an account</Text>
              </Pressable>
            </View>
          )}
          {sheet === "account" && session && (
            <AccountSheet
              s={s}
              session={session}
              setSheet={setSheet}
              isGuest={isGuest}
              syncMessage={syncMessage}
              keepLocalChanges={keepLocalChanges}
              setToast={setToast}
              logout={logout}
            />
          )}
          {sheet === "import" && !isGuest && (
            <ImportBook
              styles={s}
              accountId={storageId}
              onAdded={async (e) => {
                const next = [...books, e];
                if (
                  !(await store(
                    "books",
                    next.filter((x) => x.book.local),
                  ))
                )
                  return false;
                setBooks(next);
                setSheet("");
                setToast("Your book is on the shelf.");
                return true;
              }}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}
