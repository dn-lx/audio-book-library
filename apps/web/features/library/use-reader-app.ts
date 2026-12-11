// All the state and actions of the main screen; reader-app.tsx only draws it.
import { useCallback, useEffect, useRef, useState } from "react";
import { type Book, type Bookmark } from "@audio-book-library/core";
import { useAccount } from "../../lib/account";
import { type ReaderNote } from "@audio-book-library/core";
import { looks, useLook } from "../../lib/look";
import { usePlayback } from "../../lib/playback";
import { useReaderFullscreen } from "../../lib/reader-fullscreen";
import {
  type AnnotationDraft,
  type ReadingLocation,
} from "../reader/book-reader";
import { useNarrationJobs } from "./use-narration-jobs";
import { useScreenSize } from "./use-screen-size";
import { useLoadBooks } from "./use-load-books";
import { useBookRecords } from "./use-book-records";
import { useAudioAttach } from "./use-audio-attach";
import { useAudioActions } from "./use-audio-actions";
import { useLibraryStartup } from "./use-library-startup";
import { useAccountMenu } from "./use-account-menu";
import { useBookHistory } from "./use-book-history";
import { useBookmarks } from "./use-bookmarks";
import { useShelfActions } from "./use-shelf-actions";

export function useReaderApp() {
  const {
    account,
    isGuest,
    requestAccount,
    storage,
    logout,
    syncMessage,
    cloudVersion,
  } = useAccount();
  const {
    readSaved,
    writeSaved,
    getLocalBooks,
    putLocalBook,
    deleteLocalBook,
    cacheName,
  } = storage;
  const {
    setVersions,
    recordQueue,
    accountId,
    jobsOwner,
    jobs,
    attaching,
    setJobError,
    attachFailures,
    setAudioDialog,
    setJobs,
    setRefusedBooks,
    setJobRefresh,
    versions,
    refusedBooks,
    jobError,
    audioDialog,
    capacity,
  } = useNarrationJobs({ account });
  const [notes, setNotes] = useState<ReaderNote[]>(() =>
    readSaved("notes", []),
  );
  const [noteText, setNoteText] = useState("");
  useEffect(() => {
    if (!cloudVersion) return;
    setNotes(readSaved("notes", []));
    setBookmarks(readSaved("bookmarks", []));
  }, [cloudVersion]);
  const [sharedNext, setSharedNext] = useState<string | null>(null);
  const [sharedBusy, setSharedBusy] = useState(false);
  const [noteDraft, setNoteDraft] = useState<AnnotationDraft | null>(null);
  const [editingNote, setEditingNote] = useState<ReaderNote | null>(null);
  const [books, setBooks] = useState<Book[]>([]),
    [boot, setBoot] = useState(true),
    [error, setError] = useState(""),
    [reading, setReading] = useState(false),
    [readerKey, setReaderKey] = useState(0),
    [drawer, setDrawer] = useState(false),
    [narrow, setNarrow] = useState(false),
    [wide, setWide] = useState(false),
    [modal, setModal] = useState(""),
    [theme, setTheme] = useState("paper"),
    [bookmarks, setBookmarks] = useState<Bookmark[]>([]),
    [tab, setTab] = useState<"chapters" | "marks">("chapters"),
    [notice, setNotice] = useState(""),
    [offlineBusy, setOfflineBusy] = useState(""),
    [offlineIds, setOfflineIds] = useState<string[]>([]),
    [installed, setInstalled] = useState(false);
  const prompt = useRef<(Event & { prompt: () => Promise<void> }) | null>(null),
    timeout = useRef<ReturnType<typeof setTimeout> | null>(null),
    objects = useRef<string[]>([]);
  const notify = useCallback((text: string) => {
    setNotice(text);
    if (timeout.current) clearTimeout(timeout.current);
    timeout.current = setTimeout(() => setNotice(""), 4500);
  }, []);
  const p = usePlayback(notify, storage);
  const showPlayer =
    reading && !!p.book && p.book.chapters.some((c) => !!c.audio);
  const fullscreen = useReaderFullscreen();
  const shelfBooks = books;
  const currentBook = p.book;
  const readingLocation = useRef<ReadingLocation | null>(null);
  const reportReadingPosition = useCallback((location: ReadingLocation) => {
    readingLocation.current = location;
  }, []);
  useScreenSize({ setNarrow, setDrawer, setWide });
  const look = useLook();
  const headline = looks.find((l) => l.id === look)!.headline;
  function openModal(name: string) {
    setDrawer(false);
    setModal(name);
  }
  const { loadBooks } = useLoadBooks({
    setBoot,
    setError,
    getLocalBooks,
    setVersions,
    notify,
    isGuest,
    objects,
    setSharedNext,
    setBooks,
  });
  const { changeRecord, booksRef, playerRef, inOrder } = useBookRecords({
    books,
    p,
    recordQueue,
    accountId,
    getLocalBooks,
    putLocalBook,
    setVersions,
    objects,
    readSaved,
    writeSaved,
    setBooks,
    setReaderKey,
  });
  useAudioAttach({
    account,
    boot,
    jobsOwner,
    accountId,
    jobs,
    getLocalBooks,
    attaching,
    changeRecord,
    setJobError,
    notify,
    attachFailures,
    putLocalBook,
  });
  const { switchVersion, deleteVersion, openAudioDialog, createAudio } =
    useAudioActions({
      getLocalBooks,
      setAudioDialog,
      setJobError,
      changeRecord,
      setJobs,
      setRefusedBooks,
      setJobRefresh,
      notify,
    });
  const { moreSharedBooks } = useLibraryStartup({
    sharedNext,
    sharedBusy,
    setSharedBusy,
    setBooks,
    setSharedNext,
    notify,
    loadBooks,
    setTheme,
    readSaved,
    setBookmarks,
    prompt,
    setInstalled,
    isGuest,
    cacheName,
    setOfflineIds,
    objects,
    theme,
    writeSaved,
  });
  const { accountMenu, closeAccountMenu } = useAccountMenu();
  const { showLibrary, open, restored, showReader } = useBookHistory({
    fullscreen,
    setReading,
    setDrawer,
    setNotice,
    p,
    setTab,
    reading,
    boot,
    books,
    booksRef,
    playerRef,
  });
  const { addMark } = useBookmarks({
    isGuest,
    openModal,
    p,
    bookmarks,
    writeSaved,
    notify,
    setBookmarks,
    reading,
  });
  const { offline, removeBook } = useShelfActions({
    isGuest,
    openModal,
    notify,
    setOfflineBusy,
    cacheName,
    offlineIds,
    setOfflineIds,
    inOrder,
    deleteLocalBook,
    p,
    showLibrary,
    setBooks,
  });

  return {
    showLibrary,
    reading,
    shelfBooks,
    openModal,
    p,
    tab,
    setTab,
    writeSaved,
    setReaderKey,
    setDrawer,
    bookmarks,
    readSaved,
    setBookmarks,
    isGuest,
    notes,
    requestAccount,
    account,
    syncMessage,
    logout,
    look,
    theme,
    setTheme,
    prompt,
    installed,
    modal,
    currentBook,
    drawer,
    setModal,
    setEditingNote,
    setNoteText,
    setNoteDraft,
    editingNote,
    noteText,
    noteDraft,
    notify,
    setNotes,
    books,
    open,
    showPlayer,
    fullscreen,
    accountMenu,
    closeAccountMenu,
    wide,
    readerKey,
    narrow,
    reportReadingPosition,
    addMark,
    offline,
    offlineBusy,
    offlineIds,
    headline,
    attachFailures,
    attaching,
    loadBooks,
    setJobError,
    setJobRefresh,
    boot,
    restored,
    error,
    jobsOwner,
    jobs,
    versions,
    switchVersion,
    deleteVersion,
    removeBook,
    openAudioDialog,
    refusedBooks,
    jobError,
    sharedNext,
    moreSharedBooks,
    sharedBusy,
    showReader,
    notice,
    objects,
    setBooks,
    audioDialog,
    capacity,
    createAudio,
    setAudioDialog,
  };
}
