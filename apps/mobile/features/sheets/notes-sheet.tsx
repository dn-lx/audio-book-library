// Writing, opening, editing and deleting notes.
import {
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  FilterFunction,
  DimensionValue,
  CursorValue,
  BoxShadowValue,
} from "react-native";
import { AudioPlayer } from "expo-audio";
import { type ReadingAnchor, type ReadingSelection } from "@audio-book-library/core";
import type { ReaderNote } from "@audio-book-library/core";
import type { Entry } from "../../types";
import type { Dispatch, SetStateAction, RefObject } from "react";
import type { Colors } from "../../look";
import type { Type } from "../../theme";
import type { Styles } from "../../styles";

export function NotesSheet({
  s,
  entry,
  editingNote,
  noteDraft,
  noteText,
  setNoteText,
  colors,
  type,
  chapter,
  page,
  player,
  notes,
  store,
  setNotes,
  setEditingNote,
  setNoteDraft,
  setToast,
  books,
  readingAnchors,
  load,
  setReadingKey,
  setPage,
  setMode,
  setFollow,
  setReading,
  setSheet,
}: {
  s: Styles;
  entry: Entry | null;
  editingNote: ReaderNote | null;
  noteDraft: ReadingSelection | null;
  noteText: string;
  setNoteText: Dispatch<SetStateAction<string>>;
  colors: Colors;
  type: Type;
  chapter: number;
  page: number;
  player: AudioPlayer;
  notes: ReaderNote[];
  store: (key: string, value: unknown) => Promise<boolean>;
  setNotes: Dispatch<SetStateAction<ReaderNote[]>>;
  setEditingNote: Dispatch<SetStateAction<ReaderNote | null>>;
  setNoteDraft: Dispatch<SetStateAction<ReadingSelection | null>>;
  setToast: Dispatch<SetStateAction<string>>;
  books: Entry[];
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
  setMode: Dispatch<SetStateAction<"text" | "pdf">>;
  setFollow: Dispatch<SetStateAction<boolean>>;
  setReading: Dispatch<SetStateAction<boolean>>;
  setSheet: Dispatch<SetStateAction<string>>;
}) {
  return (
    <ScrollView keyboardShouldPersistTaps="handled">
      <Text style={s.muted}>A thought to keep, just for you.</Text>
      {(entry || editingNote) && (
        <>
          {noteDraft?.quote && (
            <Text
              style={[s.description, { fontStyle: "italic", marginTop: 16 }]}
            >
              {noteDraft.quote}
            </Text>
          )}
          <TextInput
            accessibilityLabel="Your note"
            multiline
            value={noteText}
            onChangeText={setNoteText}
            maxLength={10000}
            placeholder="What would you like to remember?"
            placeholderTextColor={colors.muted}
            style={{
              ...type.body,
              minHeight: 120,
              borderWidth: 1,
              borderColor: colors.line,
              borderRadius: 10,
              color: colors.ink,
              padding: 15,
              marginVertical: 18,
              textAlignVertical: "top",
            }}
          />
          <Pressable
            style={s.primary}
            onPress={async () => {
              if (!noteText.trim()) return;
              const n: ReaderNote = editingNote
                ? { ...editingNote, body: noteText.trim() }
                : {
                    id:
                      Date.now().toString(36) +
                      "-" +
                      Math.random().toString(36).slice(2),
                    bookId: entry!.book.id,
                    chapter,
                    page,
                    time: player.currentTime || 0,
                    body: noteText.trim(),
                    created: Date.now(),
                    ...(noteDraft || {}),
                    kind: "note",
                  };
              const next = [n, ...notes.filter((x) => x.id !== n.id)];
              if (await store("notes", next)) {
                setNotes(next);
                setNoteText("");
                setEditingNote(null);
                setNoteDraft(null);
                setToast("Your thought has been saved.");
              }
            }}
          >
            <Text style={s.primaryText}>Save note</Text>
          </Pressable>
        </>
      )}
      {notes.map((n) => (
        <View
          key={n.id}
          style={{
            paddingVertical: 18,
            borderBottomWidth: 1,
            borderColor: colors.line,
          }}
        >
          <Text style={s.muted}>
            Page {n.page} ·{" "}
            {books.find((b) => b.book.id === n.bookId)?.book.title ||
              "Your book"}
          </Text>
          <Text
            style={{
              ...type.body,
              color: colors.ink,
              fontSize: 16,
              lineHeight: 25,
              marginVertical: 12,
            }}
          >
            {n.body}
          </Text>
          <View style={{ flexDirection: "row", gap: 24 }}>
            <Pressable
              onPress={() => {
                const e = books.find((b) => b.book.id === n.bookId);
                if (e) {
                  if (n.segment !== undefined)
                    readingAnchors.current[n.bookId] = {
                      chapter: n.chapter,
                      segment: n.segment,
                      offset: n.offset || 0,
                    };
                  load(n.chapter, n.time, false, e);
                  setReadingKey((k) => k + 1);
                  setPage(n.page);
                  setMode(n.segment !== undefined ? "text" : "pdf");
                  setFollow(false);
                  setReading(true);
                  setSheet("");
                }
              }}
            >
              <Text style={s.muted}>Open page</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setEditingNote(n);
                setNoteText(n.body);
              }}
            >
              <Text style={s.muted}>Edit note</Text>
            </Pressable>
            <Pressable
              onPress={async () => {
                const next = notes.filter((x) => x.id !== n.id);
                if (await store("notes", next)) setNotes(next);
              }}
            >
              <Text style={s.muted}>Delete note</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}
