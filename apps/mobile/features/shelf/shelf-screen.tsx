// The bookshelf: headline, the books and the empty state.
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
import { EdgeInsets } from "react-native-safe-area-context";
import Feather from "@expo/vector-icons/Feather";
import { AudioPlayer } from "expo-audio";
import { type Progress, globalPosition } from "@audio-book-library/core";
import { coverColors } from "../../look";
import type { Entry } from "../../types";
import { BookCard } from "./book-card";
import type { Colors } from "../../look";
import type { RefObject, Dispatch, SetStateAction } from "react";
import type { Styles } from "../../styles";

export function ShelfScreen({
  s,
  studio,
  entry,
  insets,
  look,
  width,
  headline,
  books,
  progress,
  columns,
  libraryWidth,
  open,
  shelf,
  colors,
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
  setSheet,
  isGuest,
}: {
  s: Styles;
  studio: boolean;
  entry: Entry | null;
  insets: EdgeInsets;
  look: "shelf" | "room" | "studio";
  width: number;
  headline:
    | readonly ["Read it.", "Or hear it."]
    | readonly ["Pick up", "where you left off."]
    | readonly ["Your listening", "queue."];
  books: Entry[];
  progress: Record<string, Progress>;
  columns: number;
  libraryWidth: number;
  open: (e: Entry) => void;
  shelf: boolean;
  colors: Colors;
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
  setSheet: Dispatch<SetStateAction<string>>;
  isGuest: boolean;
}) {
  return (
    <ScrollView
      contentContainerStyle={[
        s.library,
        studio && { maxWidth: 1080 },
        { paddingBottom: entry ? 180 + insets.bottom : 40 },
      ]}
    >
      {look === "room" ? (
        <>
          <Text style={s.eyebrow}>READ A LITTLE. FEEL A LITTLE MORE.</Text>
          <Text style={[s.hero, { fontSize: width > 700 ? 66 : 54 }]}>
            Your next{`\n`}quiet <Text style={s.heroAccent}>moment.</Text>
          </Text>
          <Text style={s.intro}>
            A good book, a familiar voice.{`\n`}Pick up wherever life left you.
          </Text>
        </>
      ) : (
        <Text
          accessibilityRole="header"
          style={[s.headline, width > 700 && { fontSize: 60, lineHeight: 63 }]}
        >
          {headline[0]} {headline[1]}
        </Text>
      )}
      <View style={s.sectionHead}>
        <Text style={s.sectionTitle}>On your bookshelf</Text>
        <Text style={s.small}>
          {books.length} {books.length === 1 ? "book" : "books"}
        </Text>
      </View>
      {books.length ? (
        <View style={s.shelfGrid}>
          {books.map((e) => {
            const b = e.book,
              p = progress[b.id],
              percent =
                p && b.duration
                  ? Math.round(
                      (globalPosition(b.chapters, p.chapter, p.time) /
                        b.duration) *
                        100,
                    )
                  : 0;
            const tone = look === "room" ? null : coverColors(look, b.id);
            return (
              <BookCard
                key={b.id}
                b={b}
                s={s}
                look={look}
                width={width}
                columns={columns}
                libraryWidth={libraryWidth}
                studio={studio}
                open={open}
                e={e}
                shelf={shelf}
                tone={tone}
                p={p}
                percent={percent}
                colors={colors}
                books={books}
                store={store}
                current={current}
                player={player}
                pending={pending}
                loadToken={loadToken}
                setEntry={setEntry}
                setReading={setReading}
                setBooks={setBooks}
                storageId={storageId}
                setToast={setToast}
              />
            );
          })}
        </View>
      ) : (
        <View style={s.empty}>
          <Feather name="book-open" size={40} color={colors.accent} />
          <Text style={s.sectionTitle}>Every shelf starts with one book.</Text>
          <Text style={s.description}>
            Add a PDF and its narration to begin.
          </Text>
          <Pressable
            style={s.primary}
            onPress={() => setSheet(isGuest ? "join" : "import")}
          >
            <Text style={s.primaryText}>Add your first book</Text>
          </Pressable>
        </View>
      )}
      <View style={s.footer}>
        <Feather name="feather" size={20} color={colors.accent} />
        <Text style={s.footerText}>
          No rush. No reading streaks.{`\n`}Just you and the next page.
        </Text>
      </View>
      <Text style={[s.small, { textAlign: "center", marginTop: 20 }]}>
        Your reading place stays on this device.
      </Text>
    </ScrollView>
  );
}
