/**
 * The phone app's main screen: bookshelf, reader, audio player and book import.
 * Started by index.ts. Sign-in lives in reader-account.tsx, the text page in book-text.tsx.
 * Its styles are in styles.ts.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import Feather from "@expo/vector-icons/Feather";
import { useAudioPlayerStatus, createAudioPlayer } from "expo-audio";
import { StatusBar } from "expo-status-bar";
import {
  type Bookmark,
  type Progress,
  type ReadingAnchor,
  type ReadingSelection,
} from "@audio-book-library/core";
import { catalog } from "./assets/catalog.generated";
import ReaderAccountGate from "./reader-account";
import { useReaderAccount } from "./features/account/account-context";
import { LookProvider, lookType, useLook } from "./theme";
import { isDark, lookColors, looks } from "./look";
import type { ReaderNote } from "@audio-book-library/core";
import type { Entry } from "./types";
import { makeStyles } from "./styles";
import { AppSheet } from "./features/sheets/app-sheet";
import { ShelfScreen } from "./features/shelf/shelf-screen";
import { ReaderScreen } from "./features/reader/reader-screen";
import { PlayerBar } from "./features/player/player-bar";
import { AppHeader } from "./features/library/app-header";
import { usePlayback } from "./features/player/use-playback";
import { useReaderActions } from "./features/library/use-reader-actions";
import { usePlayerRefs } from "./features/player/use-player-refs";

export default function App() {
  return (
    <SafeAreaProvider>
      <LookProvider>
        <ReaderAccountGate>
          <AudioBookLibraryApp />
        </ReaderAccountGate>
      </LookProvider>
    </SafeAreaProvider>
  );
}

/** Holds the state and logic of the whole app after sign-in. */
function AudioBookLibraryApp() {
  const {
    session,
    isGuest,
    storageId,
    requestAccount,
    read,
    store,
    logout,
    syncMessage,
    keepLocalChanges,
  } = useReaderAccount();
  const [notes, setNotes] = useState<ReaderNote[]>([]),
    [noteText, setNoteText] = useState(""),
    [editingNote, setEditingNote] = useState<ReaderNote | null>(null);
  const [noteDraft, setNoteDraft] = useState<ReadingSelection | null>(null);
  const readingAnchors = useRef<Record<string, ReadingAnchor>>({});
  const [readingKey, setReadingKey] = useState(0);
  useEffect(() => {
    read<ReaderNote[]>("notes", []).then(setNotes);
  }, [read]);
  const insets = useSafeAreaInsets(),
    { width } = useWindowDimensions();
  const [theme, setTheme] = useState("paper"),
    [books, setBooks] = useState<Entry[]>(catalog),
    [entry, setEntry] = useState<Entry | null>(null),
    [reading, setReading] = useState(false),
    [chapter, setChapter] = useState(0),
    [page, setPage] = useState(1),
    [mode, setMode] = useState<"text" | "pdf">("text"),
    [follow, setFollow] = useState(true),
    [rate, setRate] = useState(1),
    [marks, setMarks] = useState<Bookmark[]>([]),
    [progress, setProgress] = useState<Record<string, Progress>>({}),
    [sheet, setSheet] = useState(""),
    [reduce, setReduce] = useState(false),
    [toast, setToast] = useState(""),
    [loadError, setLoadError] = useState(""),
    [ready, setReady] = useState(false),
    [sleep, setSleep] = useState(0);
  useEffect(() => {
    if (sheet !== "notes") setNoteDraft(null);
  }, [sheet]);
  const { look } = useLook(),
    colors = lookColors(look, theme),
    type = lookType[look],
    s = useMemo(() => makeStyles(colors, look), [colors, look]),
    shelf = look === "shelf",
    studio = look === "studio",
    headline = looks.find((l) => l.id === look)!.headline,
    // Open Shelf lays covers out side by side when there is room.
    libraryWidth = Math.min(width, 1100) - 50,
    columns = shelf ? Math.max(1, Math.floor((libraryWidth + 24) / 324)) : 1,
    rail = shelf && width >= 1024 && (entry?.book.chapters.length || 0) > 1,
    // A narrow reader header has no spare slot; Themes stays under My account.
    themesInHeader = !reading || studio || width >= 430;
  const {
    current,
    pending,
    lastSaved,
    paragraphY,
    loadToken,
    fade,
    loadRef,
    scroll,
    sleepDeadline,
  } = usePlayerRefs();
  const [player, setPlayer] = useState(() =>
      createAudioPlayer(null, {
        updateInterval: 100,
        keepAudioSessionActive: true,
      }),
    ),
    status = useAudioPlayerStatus(player);
  useEffect(
    () => () => {
      player.remove();
    },
    [player],
  );
  const { ch, active, save, load } = usePlayback({
    entry,
    chapter,
    status,
    read,
    setBooks,
    setProgress,
    readingAnchors,
    setMarks,
    setTheme,
    setRate,
    setReady,
    setLoadError,
    setReduce,
    toast,
    setToast,
    current,
    player,
    page,
    mode,
    follow,
    store,
    pending,
    lastSaved,
    setEntry,
    setChapter,
    setPage,
    setFollow,
    paragraphY,
    setMode,
    loadToken,
    setPlayer,
    rate,
    reduce,
    fade,
    loadRef,
    scroll,
  });
  const {
    open,
    bookmark,
    updatePageCount,
    seek,
    turn,
    stepChapter,
    skip,
    toggle,
    setSleepTimer,
    changeRate,
  } = useReaderActions({
    progress,
    loadRef,
    setPage,
    setFollow,
    setMode,
    setReadingKey,
    setReading,
    entry,
    setLoadError,
    status,
    player,
    ch,
    chapter,
    isGuest,
    setSheet,
    mode,
    readingAnchors,
    page,
    active,
    marks,
    setMarks,
    store,
    setToast,
    sleepDeadline,
    setSleep,
    setRate,
    setEntry,
    setBooks,
  });
  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <StatusBar style={isDark(look, theme) ? "light" : "dark"} />
      <AppHeader
        s={s}
        save={save}
        setReading={setReading}
        width={width}
        colors={colors}
        reading={reading}
        setSheet={setSheet}
        studio={studio}
        theme={theme}
        setTheme={setTheme}
        store={store}
        themesInHeader={themesInHeader}
        isGuest={isGuest}
      />
      {!ready ? (
        <View style={s.loading}>
          <ActivityIndicator color={colors.accent} />
          <Text style={s.muted}>Opening your reading room…</Text>
        </View>
      ) : !reading ? (
        <ShelfScreen
          s={s}
          studio={studio}
          entry={entry}
          insets={insets}
          look={look}
          width={width}
          headline={headline}
          books={books}
          progress={progress}
          columns={columns}
          libraryWidth={libraryWidth}
          open={open}
          shelf={shelf}
          colors={colors}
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
          setSheet={setSheet}
          isGuest={isGuest}
        />
      ) : entry && ch ? (
        <ReaderScreen
          s={s}
          fade={fade}
          entry={entry}
          insets={insets}
          rail={rail}
          chapter={chapter}
          readingAnchors={readingAnchors}
          load={load}
          status={status}
          setReadingKey={setReadingKey}
          progress={progress}
          mode={mode}
          setMode={setMode}
          bookmark={bookmark}
          colors={colors}
          page={page}
          updatePageCount={updatePageCount}
          readingKey={readingKey}
          follow={follow}
          setFollow={setFollow}
          theme={theme}
          setTheme={setTheme}
          store={store}
          notes={notes}
          setPage={setPage}
          seek={seek}
          player={player}
          setProgress={setProgress}
          pending={pending}
          isGuest={isGuest}
          setSheet={setSheet}
          setNoteDraft={setNoteDraft}
          setNoteText={setNoteText}
          setEditingNote={setEditingNote}
          setNotes={setNotes}
          setToast={setToast}
          turn={turn}
          ch={ch}
        />
      ) : null}
      {entry && ch && (
        <PlayerBar
          s={s}
          insets={insets}
          setReading={setReading}
          entry={entry}
          ch={ch}
          setSheet={setSheet}
          rate={rate}
          sleep={sleep}
          loadError={loadError}
          load={load}
          chapter={chapter}
          status={status}
          stepChapter={stepChapter}
          skip={skip}
          colors={colors}
          toggle={toggle}
          seek={seek}
        />
      )}
      {toast && (
        <View
          accessibilityRole="alert"
          style={[s.toast, { bottom: entry ? 170 + insets.bottom : 30 }]}
        >
          <Feather name="check" size={17} color={colors.paper} />
          <Text style={s.toastText}>{toast}</Text>
        </View>
      )}
      <AppSheet
        sheet={sheet}
        reduce={reduce}
        setSheet={setSheet}
        s={s}
        insets={insets}
        colors={colors}
        entry={entry}
        chapter={chapter}
        load={load}
        status={status}
        setReading={setReading}
        marks={marks}
        readingAnchors={readingAnchors}
        setReadingKey={setReadingKey}
        setPage={setPage}
        setFollow={setFollow}
        setMode={setMode}
        setMarks={setMarks}
        store={store}
        setSleepTimer={setSleepTimer}
        rate={rate}
        changeRate={changeRate}
        editingNote={editingNote}
        noteDraft={noteDraft}
        noteText={noteText}
        setNoteText={setNoteText}
        type={type}
        page={page}
        player={player}
        notes={notes}
        setNotes={setNotes}
        setEditingNote={setEditingNote}
        setNoteDraft={setNoteDraft}
        setToast={setToast}
        books={books}
        isGuest={isGuest}
        requestAccount={requestAccount}
        session={session}
        syncMessage={syncMessage}
        keepLocalChanges={keepLocalChanges}
        logout={logout}
        storageId={storageId}
        setBooks={setBooks}
      />
    </View>
  );
}
