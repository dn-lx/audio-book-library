"use client";
/**
 * The main screen: sidebar, bookshelf, dialogs, and the bottom play bar.
 * Shown by app/page.tsx inside AccountGate. The open book itself is drawn by
 * BookReader.tsx; audio playback lives in lib/playback.ts.
 */
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  Fragment,
} from "react";
import {
  AnimatePresence,
  motion,
  MotionConfig,
  useReducedMotion,
} from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bookmarks,
  BookmarkSimple,
  Check,
  CaretRight,
  Clock,
  DownloadSimple,
  Headphones,
  Info,
  Leaf,
  List,
  MagnifyingGlass,
  Minus,
  Moon,
  Notebook,
  Pause,
  Play,
  Plus,
  Question,
  SkipBack,
  SkipForward,
  SpeakerHigh,
  Sun,
  UploadSimple,
  X,
  ArrowsOut,
  ArrowCounterClockwise,
  ArrowClockwise,
  DeviceMobile,
  DotsThree,
  Trash,
  User,
  Palette,
} from "@phosphor-icons/react";
import {
  type Book,
  type Bookmark,
  type Progress,
  clamp,
  formatTime,
  listeningLength,
  narrationFailureMessage,
  segmentAt,
  narrationPosition,
  validateBook,
  readerClient,
  ReaderApiError,
  type NarrationCapacity,
  type NarrationJob,
  type NormalizedBookSource,
  type BookEdition,
  addEdition,
  activateEdition,
  removeEdition,
  knowsEdition,
  switchProgress,
  editionLabel,
  humanizeVoiceLabel,
} from "@pagechime/core";
import { materialize, type StoredBook } from "../lib/storage";
import SyncChoice from "./sync-choice";
import { CreateAudioDialog, withVoice, type VoicePick, type VoiceRequest } from "./voice-picker";
import { unpackZip } from "../lib/zip";
import { useAccount } from "../lib/account";
import { type ReaderNote } from "@pagechime/core";
import AccountPanel from "./account-panel";
import AddBookWizard from "./add-book-wizard";
import Modal from "./modal";
import { savedPlacePercent } from "../lib/saved-percent";
import ThemePicker from "./theme-picker";
import { looks, useLook } from "../lib/look";
import SharedBookUpload from "./shared-book-upload";
import { sharedCatalog } from "../lib/shared-library";
import { usePlayback, type Playback } from "../lib/playback";
import { useReaderFullscreen } from "../lib/reader-fullscreen";
import Reader, {
  type AnnotationDraft,
  type ReadingLocation,
} from "./book-reader";
const api = readerClient("/api/reader");
const activeJob = (job: NarrationJob) => ["queued", "synthesizing", "aligning", "packaging"].includes(job.status);
function jobStatus(job: NarrationJob) {
  const percent = Math.round(job.progressPct);
  switch (job.status) {
    case "queued": return "In queue — starting soon…";
    case "synthesizing": return `Creating audio · ${percent}%`;
    case "aligning": return `Syncing words · ${percent}%`;
    case "packaging": return "Finishing up…";
    case "ready": return "Attaching audio…";
    case "failed": return narrationFailureMessage(job.error);
  }
}
const progressUnavailable = "Audio progress unavailable.";
const attachFailed = "Could not attach audio. Refresh the library to retry.";
/** Server's message for a refused job (new backend sends a code); otherwise the generic text. */
const jobErrorText = (e: unknown, fallback: string) =>
  e instanceof ReaderApiError && e.code ? e.message : fallback;
/** Object URLs created for a materialized local book. */
const blobUrls = (book: Book) =>
  [book.pdf, book.cover, ...book.chapters.map((c) => c.audio)].filter((u): u is string => !!u?.startsWith("blob:"));
const spring = { type: "spring" as const, stiffness: 280, damping: 30 };
function IconButton({
  label,
  onClick,
  children,
  active = false,
  className = "",
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  active?: boolean;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      className={`icon-button ${active ? "selected" : ""} ${className}`}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
/** Cover image URL for a book, or undefined after it fails; resets when the book or URL changes. */
function useCoverImage(book: Book) {
  const key = book.cover ? `${book.id}\n${book.cover}` : "";
  const [failed, setFailed] = useState("");
  return {
    src: key && failed !== key ? book.cover : undefined,
    onError: () => setFailed(key),
  };
}
function Cover({ book, small = false }: { book: Book; small?: boolean }) {
  const image = useCoverImage(book);
  if (image.src)
    return (
      <div className={`book-cover has-image ${small ? "small" : ""}`}>
        <img
          className="cover-image"
          src={image.src}
          alt="Book cover"
          onError={image.onError}
        />
      </div>
    );
  const tone = book.coverTone ?? ([...book.id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 4);
  return (
    <div
      className={`book-cover ${small ? "small" : ""}`}
      data-tone={tone}
      aria-label={`${book.title} cover`}
    >
      <div className="cover-spine" />
      <span className="cover-eyebrow">{book.author.toUpperCase()}</span>
      <div className="cover-name">
        {book.title}
      </div>
      <div className="cover-rule" />
      <span className="cover-subtitle">
        {book.subtitle || "A little time, a good book."}
      </span>
      <span className="cover-edition">{book.author}</span>
    </div>
  );
}
function AudioBars({ playing }: { playing: boolean }) {
  return (
    <span
      className={`audio-bars ${playing ? "playing" : ""}`}
      aria-hidden="true"
    >
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}
function isPiperEdition(edition: Book, source: Book) {
  return (
    !source.local &&
    !edition.local &&
    source.narration === "kokoro" &&
    edition.narration === "piper" &&
    edition.sourceBookId === source.id &&
    edition.id === `${source.id}-piper`
  );
}
/** The book named in the page address, if any. */
/** Reading it from the address lets a reload or the Back button reopen the same book. */
function addressedBook() {
  if (!location.hash.startsWith("#read=")) return "";
  try {
    return decodeURIComponent(location.hash.slice(6));
  } catch {
    return "";
  }
}
/** Holds most of the app's state: the list of books, which one is open and which dialog is showing. */
export default function ReaderApp() {
  const { account, isGuest, requestAccount, storage, logout, syncMessage, cloudVersion } =
    useAccount();
  const {
    readSaved,
    writeSaved,
    getLocalBooks,
    putLocalBook,
    deleteLocalBook,
    cacheName,
  } = storage;
  const [jobs, setJobs] = useState<NarrationJob[]>([]);
  const [jobRefresh, setJobRefresh] = useState(0);
  const [versions, setVersions] = useState<Record<string, StoredBook>>({});
  const [audioDialog, setAudioDialog] = useState<{ bookId: string; title: string; source: NormalizedBookSource; initial?: VoicePick } | null>(null);
  const [jobError, setJobError] = useState("");
  const [capacity, setCapacity] = useState<NarrationCapacity | undefined>(undefined);
  const [refusedBooks, setRefusedBooks] = useState<string[]>([]);
  const attaching = useRef(new Set<string>());
  const attachFailures = useRef(new Set<string>());
  const recordQueue = useRef<Promise<unknown>>(Promise.resolve());
  const jobsOwner = useRef<string | undefined>(undefined);
  const accountId = useRef(account?.id);
  accountId.current = account?.id;
  useEffect(() => {
    if (!account) { setJobs([]); setCapacity(undefined); setRefusedBooks([]); setJobError(""); return; }
    let cancelled = false, timer: ReturnType<typeof setTimeout> | undefined;
    async function poll() {
      try {
        const result = await api.listNarrationJobs();
        if (cancelled) return;
        jobsOwner.current = account?.id;
        setJobs(result.jobs);
        setCapacity(result.capacity);
        // Only clear this poll's own error; keep messages from refused attempts.
        setJobError(e => e === progressUnavailable ? "" : e);
        if (result.jobs.some(activeJob)) timer = setTimeout(poll, 5000);
      } catch {
        if (!cancelled) { setJobError(e => e || progressUnavailable); timer = setTimeout(poll, 5000); }
      }
    }
    void poll();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [account?.id, jobRefresh]);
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
  const showPlayer = reading && !!p.book && p.book.chapters.some(c => !!c.audio);
  const fullscreen = useReaderFullscreen();
  const shelfBooks = books;
  const currentBook = p.book;
  const readingLocation = useRef<ReadingLocation | null>(null);
  const reportReadingPosition = useCallback((location: ReadingLocation) => {
    readingLocation.current = location;
  }, []);
  useEffect(() => {
    const query = matchMedia("(max-width: 767px)");
    const changed = () => {
      setNarrow(query.matches);
      if (!query.matches) setDrawer(false);
    };
    changed();
    query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  }, []);
  useEffect(() => {
    const query = matchMedia("(min-width: 1280px)");
    const changed = () => setWide(query.matches);
    changed();
    query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  }, []);
  const look = useLook();
  const headline = looks.find((l) => l.id === look)!.headline;
  function openModal(name: string) {
    setDrawer(false);
    setModal(name);
  }
  const loadBooks = useCallback(async () => {
    setBoot(true);
    setError("");
    const localPromise = getLocalBooks()
      .then((records) => {
        setVersions(Object.fromEntries(records.map((r) => [r.book.id, r])));
        return records.map(materialize);
      })
      .catch(() => {
        notify("Local library storage is unavailable in this browser.");
        return [] as Book[];
      });
    const sharedPromise = sharedCatalog()
      .then((d) => ({ ...d, failed: false }))
      .catch(() => {
        notify(
          "Newly published books could not refresh. Please retry the library.",
        );
        return { books: [] as Book[], next: null, failed: true };
      });
    let entries: Book[] = [],
      onlineFailed = false,
      libraryError = "";
    try {
      const r = await fetch("/library.json", { cache: "no-store" });
      if (!r.ok) throw Error("The library could not load.");
      let data: { books: { url: string }[] };
      try {
        data = await r.json();
      } catch {
        throw Error(
          "The library returned an unreadable response. Reload Pagechime and retry.",
        );
      }
      if (!data || !Array.isArray(data.books))
        throw Error(
          "The shared library catalog is incomplete. Please retry shortly.",
        );
      const results = await Promise.allSettled(
        (data.books || []).map(async (x: { url: string }) => {
          const u = new URL(x.url, location.href);
          if (u.origin !== location.origin)
            throw Error("A library file has an invalid address.");
          const res = await fetch(u);
          if (!res.ok) throw Error("A book could not load.");
          return validateBook(await res.json());
        }),
      );
      entries = results.flatMap((r) =>
        r.status === "fulfilled" ? [r.value as Book] : [],
      );
      if (results.some((r) => r.status === "rejected")) {
        onlineFailed = true;
        notify(
          "Some books could not load. Your saved imports are still available.",
        );
      }
    } catch (error) {
      onlineFailed = true;
      libraryError =
        error instanceof Error
          ? error.message
          : "The shared library could not load.";
      notify(
        isGuest
          ? "The shared library could not load. Please retry."
          : "The online library is unavailable. Your saved imports are still available.",
      );
    }
    const locals = await localPromise;
    locals.forEach((b) =>
      objects.current.push(b.pdf, ...b.chapters.map((c) => c.audio)),
    );
    const shared = await sharedPromise;
    setSharedNext(shared.next);
    setBooks([...entries, ...shared.books, ...locals]);
    if (
      (onlineFailed || shared.failed) &&
      !entries.length &&
      !shared.books.length &&
      !locals.length
    )
      setError(
        libraryError ||
          (isGuest
            ? "Check your connection and retry the shared library."
            : "Check your connection and retry, or add a book from your device."),
      );
    setBoot(false);
  }, [notify]);
  const booksRef = useRef(books);
  booksRef.current = books;
  const playerRef = useRef(p);
  playerRef.current = p;
  /** Edits of stored books run one after another, so two versions never overwrite each other. */
  function inOrder<T>(work: () => Promise<T>) {
    const run = recordQueue.current.then(work);
    recordQueue.current = run.catch(() => {});
    return run;
  }
  /** The only safe way to edit a stored book. The owner check stops a late edit landing in another account. */
  function changeRecord(bookId: string, change: (record: StoredBook) => StoredBook) {
    const owner = accountId.current;
    return inOrder(async () => {
      const current = (await getLocalBooks()).find(r => r.book.id === bookId);
      if (!current || accountId.current !== owner) return;
      const updated = change(current);
      if (updated === current) return;
      await putLocalBook(updated);
      if (accountId.current !== owner) return;
      setVersions(v => ({ ...v, [bookId]: updated }));
      if (updated.audio !== current.audio) showRecord(current, updated);
    });
  }
  /** Puts a changed recording on the shelf and in the player, keeping the reading place. */
  function showRecord(previous: StoredBook, updated: StoredBook) {
    const id = updated.book.id, player = playerRef.current;
    const loaded = player.book?.local && player.book.id === id ? player.book : null;
    const shown = booksRef.current.find(b => b.local && b.id === id);
    const next = materialize(updated);
    objects.current.push(...blobUrls(next));
    if (loaded) player.close(); // Saves the current place and stops the old audio.
    const saved = readSaved<Progress | null>("progress." + id, null);
    if (saved) writeSaved("progress." + id, { ...switchProgress(saved, previous.book, updated.book), updated: Date.now() });
    setBooks(bs => bs.map(b => b.local && b.id === id ? next : b));
    if (loaded) { player.open(next); setReaderKey(k => k + 1); }
    const old = new Set([shown, loaded].flatMap(b => b ? blobUrls(b) : []));
    old.forEach(u => URL.revokeObjectURL(u));
    objects.current = objects.current.filter(u => !old.has(u));
  }
  useEffect(() => {
    if (!account || boot || jobsOwner.current !== account.id) return;
    const owner = account.id;
    const cancelled = () => accountId.current !== owner;
    const newest = new Map<string, NarrationJob>();
    for (const job of jobs) if (!newest.has(job.bookId) || newest.get(job.bookId)!.createdAt < job.createdAt) newest.set(job.bookId, job);
    /** A finished audio job arrives as a ZIP: download it, check it, and add it to the book as a new audio version. */
    async function attach(job: NarrationJob) {
      try {
        const record = (await getLocalBooks()).find(r => r.book.id === job.bookId);
        if (!record || knowsEdition(record, job.id)) return;
        const { url } = await api.getNarrationBundle(job.id);
        const response = await fetch(url);
        if (!response.ok) throw Error("Bundle download failed.");
        const bundle = await unpackZip(await response.blob());
        const raw = bundle.bookJson as Book;
        if (!raw || !Array.isArray(raw.chapters) || !raw.chapters.length) throw Error("Invalid audio bundle.");
        const orderedAudio = raw.chapters.map(c => {
          const name = c.file || c.audio, blob = bundle.files.get(name);
          if (!blob || !blob.size) throw Error("Audio file missing from bundle.");
          return { name, blob };
        });
        const book = validateBook({ ...raw, id: record.book.id, pdf: '', cover: undefined });
        if (record.pdf) {
          // Narration bundles use page 1. Restore the PDF locations of the original paragraphs.
          book.pageCount = record.book.pageCount;
          book.chapters = book.chapters.map((chapter, i) => {
            const original = record.book.chapters[i];
            const segments = chapter.segments.map((segment, j) => {
              const prior = original?.segments[j];
              return prior?.text === segment.text ? { ...segment, page: prior.page } : segment;
            });
            return { ...chapter, firstPage: segments[0]?.page ?? original?.firstPage ?? 1, segments };
          });
        }
        if (cancelled()) { attaching.current.delete(job.id); return; }
        const engine = job.engine, engineUsed = job.engineUsed, voice = job.voicePreset ?? "";
        const edition: BookEdition = { id: job.id, engine, ...(engineUsed ? { engineUsed } : {}), voice, label: editionLabel(engineUsed ?? engine, voice), createdAt: job.createdAt, priceUsd: job.chargedUsd, book, audio: orderedAudio };
        const cover = bundle.files.get('cover.webp');
        await changeRecord(job.bookId, current => {
          const added = addEdition(current, edition);
          return added === current || current.cover || !cover ? added : { ...added, cover };
        });
        if (cancelled()) return;
        setJobError(e => e === attachFailed ? "" : e);
        notify("Audio ready");
      } catch {
        if (cancelled()) { attaching.current.delete(job.id); return; }
        // Each job is tried once per session; only a book's newest job is worth reporting.
        if (newest.get(job.bookId)?.id === job.id) {
          attachFailures.current.add(job.id);
          setJobError(attachFailed);
        }
      }
    }
    // Newest first, so a book without audio starts with its latest recording.
    const pending = jobs.filter(j => j.status === "ready" && !attaching.current.has(j.id)).sort((a, z) => z.createdAt.localeCompare(a.createdAt));
    pending.forEach(j => attaching.current.add(j.id));
    void (async () => { for (const job of pending) await attach(job); })();
  }, [account?.id, jobs, boot, getLocalBooks, putLocalBook, notify]);
  async function openAudioDialog(book: Book, initial?: VoicePick) {
    try {
      const record = (await getLocalBooks()).find(r => r.book.id === book.id);
      if (!record) throw Error("Book unavailable.");
      const source: NormalizedBookSource = record.narrationSource || {
        schemaVersion: 1, id: book.id, title: book.title, author: book.author, sourceType: "text",
        chapters: record.book.chapters.map((chapter, i) => {
          const paragraphs = chapter.segments.map(segment => segment.text.trim()).filter(Boolean);
          return { id: `chapter-${i + 1}`, title: chapter.title, paragraphs, text: paragraphs.join("\n\n") };
        }),
      };
      if (source.chapters.some(chapter => !chapter.text.trim())) throw Error("Text unavailable.");
      setAudioDialog({ bookId: book.id, title: book.title, source, initial });
    } catch {
      setJobError("Could not start audio. Please check the book text and try again.");
    }
  }
  async function createAudio(bookId: string, source: NormalizedBookSource, request: VoiceRequest) {
    try {
      await changeRecord(bookId, r => r.narrationSource ? r : { ...r, narrationSource: source });
      const { job } = await api.createNarrationJob({ bookId, source: withVoice(source, request.voicePreset), ...request });
      setJobs(current => [job, ...current.filter(existing => existing.id !== job.id)]);
      setRefusedBooks(ids => ids.filter(id => id !== bookId));
      setJobError(""); setJobRefresh(n => n + 1);
      setAudioDialog(null);
    } catch (e) {
      setJobError(jobErrorText(e, "Could not start audio. Please try again."));
      setRefusedBooks(ids => ids.includes(bookId) ? ids : [...ids, bookId]);
      setJobRefresh(n => n + 1);
      throw e; // The dialog stays open and explains.
    }
  }
  function switchVersion(bookId: string, editionId: string) {
    void changeRecord(bookId, r => activateEdition(r, editionId))
      .catch(() => notify("The voice could not be changed. Please try again."));
  }
  function deleteVersion(book: Book, edition: BookEdition) {
    if (!confirm(`Delete the “${humanizeVoiceLabel(edition.label)}” version of “${book.title}” from this device?`)) return;
    void changeRecord(book.id, r => removeEdition(r, edition.id))
      .catch(() => notify("The version could not be deleted. Please try again."));
  }
  async function moreSharedBooks() {
    if (!sharedNext || sharedBusy) return;
    setSharedBusy(true);
    try {
      const data = await sharedCatalog(sharedNext);
      setBooks((bs) => [
        ...bs,
        ...data.books.filter((b) => !bs.some((x) => x.id === b.id)),
      ]);
      setSharedNext(data.next);
    } catch {
      notify("More books could not load. Please retry.");
    } finally {
      setSharedBusy(false);
    }
  }
  useEffect(() => {
    loadBooks();
    setTheme(readSaved("theme", "paper"));
    setBookmarks(readSaved("bookmarks", []));
    const handler = (e: Event) => {
      e.preventDefault();
      prompt.current = e as Event & { prompt: () => Promise<void> };
      setInstalled(false);
    };
    window.addEventListener("beforeinstallprompt", handler);
    if (matchMedia("(display-mode: standalone)").matches) setInstalled(true);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (!isGuest && "caches" in window)
      caches
        .open(cacheName)
        .then(async (cache) => {
          const keys = await cache.keys();
          setOfflineIds([
            ...new Set(
              keys
                .filter((k) => new URL(k.url).pathname.endsWith("/.complete"))
                .map((k) => /\/books\/([^/]+)\//.exec(k.url)?.[1])
                .filter(Boolean) as string[],
            ),
          ]);
        })
        .catch(() => {});
    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      objects.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [loadBooks]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    writeSaved("theme", theme);
  }, [theme]);
  const accountMenu = useRef<HTMLDetailsElement>(null);
  function closeAccountMenu(refocus = false) {
    const menu = accountMenu.current;
    if (!menu?.open) return;
    menu.open = false;
    // Dialogs return focus to the element that had it, so leave it on the visible button.
    if (refocus) menu.querySelector("summary")?.focus();
  }
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!accountMenu.current?.contains(e.target as Node)) closeAccountMenu();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && accountMenu.current?.open) closeAccountMenu(true);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  function showReader() {
    void fullscreen.enterOnBookOpen();
    setReading(true);
    setDrawer(false);
  }
  function showLibrary() {
    setNotice("");
    void fullscreen.exit();
    p.pause();
    setReading(false);
    setDrawer(false);
  }
  function open(book: Book, autoplay = false) {
    showReader();
    p.open(book, autoplay);
    setTab("chapters");
  }
  // An open book has its own history entry and address, so the browser's Back
  // returns to the shelf and a reload returns to the book.
  const [restored, setRestored] = useState(false);
  const openedId = reading ? p.book?.id : undefined;
  useEffect(() => {
    if (boot || restored) return;
    const book = books.find((b) => b.id === addressedBook());
    if (book) {
      p.open(book);
      setReading(true);
    }
    setRestored(true);
  }, [boot, restored, books]);
  useEffect(() => {
    if (!restored) return;
    if (openedId) {
      if (addressedBook() === openedId) return;
      const address = "#read=" + encodeURIComponent(openedId);
      if (history.state?.pagechimeBook) history.replaceState({ pagechimeBook: true }, "", address);
      else history.pushState({ pagechimeBook: true }, "", address);
    } else if (history.state?.pagechimeBook) history.back();
    else if (location.hash.startsWith("#read="))
      history.replaceState(null, "", location.pathname + location.search);
  }, [restored, openedId]);
  useEffect(() => {
    const moved = () => {
      const book = booksRef.current.find((b) => b.id === addressedBook());
      if (!book) {
        showLibrary();
        return;
      }
      if (playerRef.current.book?.id !== book.id) playerRef.current.open(book);
      setReading(true);
      setDrawer(false);
    };
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, [fullscreen.exit]);
  const addMark = useCallback(
    (location?: Partial<Bookmark>) => {
      if (isGuest) {
        openModal("join");
        return;
      }
      if (!p.book) return;
      const ch = p.book.chapters[p.chapter],
        seg = ch.segments[segmentAt(ch.segments, p.time)];
      const mark: Bookmark = {
        id: crypto.randomUUID(),
        bookId: p.book.id,
        chapter: p.chapter,
        time: p.time,
        page: p.page,
        text: seg?.text || ch.title,
        created: Date.now(),
        ...location,
      };
      const next = [mark, ...bookmarks];
      if (!writeSaved("bookmarks", next)) {
        notify("Your bookmark could not be saved. Please try again.");
        return;
      }
      setBookmarks(next);
      notify("A little bookmark, right here.");
    },
    [p.book, p.chapter, p.time, p.page, bookmarks, notify],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (
        el.closest(
          'input,textarea,select,button,[contenteditable="true"],dialog',
        )
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        openModal("search");
        return;
      }
      if (!reading || !p.book) return;
      if (e.code === "Space") {
        e.preventDefault();
        p.toggle();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [reading, p.book, p.toggle, p.skip, addMark]);
  /** Saves every file of a book in the browser cache (or removes it) so it can be read without internet. */
  async function offline(b: Book) {
    if (isGuest) {
      openModal("join");
      return;
    }
    if (b.local) {
      notify("Imported books are already saved on this device.");
      return;
    }
    if (!("caches" in window)) {
      notify(
        "Offline storage needs a supported browser and a secure connection.",
      );
      return;
    }
    setOfflineBusy("Starting…");
    const added: string[] = [];
    let downloadCache: Cache | null = null;
    try {
      const cache = await caches.open(cacheName);
      downloadCache = cache;
      if (offlineIds.includes(b.id)) {
        const keys = await cache.keys();
        await Promise.all(
          keys
            .filter((k) =>
              new URL(k.url).pathname.startsWith(`/books/${b.id}/`),
            )
            .map((k) => cache.delete(k)),
        );
        setOfflineIds((x) => x.filter((v) => v !== b.id));
        notify("Offline copy removed. Your bookmarks are kept.");
        return;
      }
      const urls = [
        `/books/${b.id}/book.json`,
        b.pdf,
        ...(b.cover ? [b.cover] : []),
        ...b.chapters.map((c) => c.audio),
      ];
      for (let i = 0; i < urls.length; i++) {
        setOfflineBusy(`Saving ${i + 1} of ${urls.length}`);
        const response = await fetch(urls[i]);
        if (
          !response.ok ||
          response.redirected ||
          response.headers.get("content-type")?.includes("text/html")
        )
          throw new Error("A book file could not be saved.");
        if (!(await cache.match(urls[i]))) added.push(urls[i]);
        await cache.put(urls[i], response);
      }
      const library = await fetch("/library.json");
      if (library.ok) await cache.put("/library.json", library);
      await cache.put(`/books/${b.id}/.complete`, new Response("ready"));
      setOfflineIds((x) => [...x, b.id]);
      notify("The whole book is saved for offline reading and listening.");
    } catch {
      if (downloadCache)
        await Promise.all(added.map((url) => downloadCache!.delete(url)));
      notify(
        "Offline saving could not finish. Check your connection or available storage and retry.",
      );
    } finally {
      setOfflineBusy("");
    }
  }
  async function removeBook(b: Book) {
    if (
      !confirm(`Remove “${b.title}” and its imported files from this device?`)
    )
      return;
    try {
      await inOrder(() => deleteLocalBook(b.id));
      if (p.book?.id === b.id) {
        p.close();
        showLibrary();
      }
      setBooks((x) => x.filter((v) => v.id !== b.id));
      URL.revokeObjectURL(b.pdf);
      b.chapters.forEach((c) => URL.revokeObjectURL(c.audio));
      notify("Book removed from this device.");
    } catch {
      notify("The book could not be removed. Please try again.");
    }
  }
  const sidebar = (
    <>
      <button
        className="brand"
        onClick={showLibrary}
        aria-label="Pagechime library"
      >
        <Leaf size={30} weight="duotone" />
        <span>
          Pagechime<span className="brand-dot">.</span>
        </span>
      </button>
      <p className="nav-label">YOUR LITTLE CORNER</p>
      <button
        className={`nav-item ${!reading ? "active" : ""}`}
        onClick={showLibrary}
      >
        <BookOpen />
        My library<span className="count">{shelfBooks.length}</span>
      </button>
      <button className="nav-item" onClick={() => openModal("search")}>
        <MagnifyingGlass />
        Find a passage<kbd>⌘ K</kbd>
      </button>
      {reading && p.book && (
        <div className="book-navigation">
          <div className="sidebar-book">
            <span>NOW OPEN</span>
            <strong>{p.book.title}</strong>
            <p>{p.book.author}</p>
          </div>
          <div className="sidebar-tabs">
            <button
              className={tab === "chapters" ? "on" : ""}
              onClick={() => setTab("chapters")}
            >
              Contents
            </button>
            <button
              className={tab === "marks" ? "on" : ""}
              onClick={() => setTab("marks")}
            >
              Bookmarks
            </button>
          </div>
          {tab === "chapters" ? (
            <nav aria-label="Book chapters" className="chapters">
              {p.book.chapters.map((ch, i) => (
                <button
                  key={i}
                  aria-current={i === p.chapter ? "true" : undefined}
                  className={i === p.chapter ? "current" : ""}
                  onClick={() => {
                    writeSaved("follow." + p.book!.id, true);
                    p.load(i, 0, p.playing);
                    setReaderKey((k) => k + 1);
                    setDrawer(false);
                  }}
                >
                  <span className="chapter-number">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>
                    {ch.title}
                    <small>
                      {ch.skipByDefault
                        ? "Reference · tap to open"
                        : ch.audio
                          ? listeningLength(ch.duration)
                          : "Text only"}
                    </small>
                  </span>
                  {i === p.chapter && ch.audio ? (
                    <AudioBars playing={p.playing} />
                  ) : (
                    <CaretRight size={13} />
                  )}
                </button>
              ))}
            </nav>
          ) : (
            <div className="marks-list">
              {bookmarks.filter((m) => m.bookId === p.book?.id).length ? (
                bookmarks
                  .filter((m) => m.bookId === p.book?.id)
                  .map((m) => (
                    <div className="mark" key={m.id}>
                      <button
                        onClick={() => {
                          writeSaved(
                            "view." + m.bookId,
                            m.reading ? "text" : "pdf",
                          );
                          if (m.reading)
                            writeSaved("progress." + m.bookId, {
                              ...readSaved("progress." + m.bookId, {}),
                              chapter: m.chapter,
                              time: m.time,
                              page: m.page,
                              reading: m.reading,
                              updated: Date.now(),
                            });
                          writeSaved("follow." + m.bookId, false);
                          p.load(m.chapter, m.time, false);
                          p.setPage(m.page);
                          setReaderKey((k) => k + 1);
                          setDrawer(false);
                        }}
                      >
                        <BookmarkSimple weight="fill" />
                        <span>
                          {m.text.slice(0, 95)}
                          <small>
                            Page {m.page} · {formatTime(m.time)}
                          </small>
                        </span>
                      </button>
                      <IconButton
                        label="Remove bookmark"
                        onClick={() => {
                          const next = bookmarks.filter((x) => x.id !== m.id);
                          setBookmarks(next);
                          writeSaved("bookmarks", next);
                        }}
                      >
                        <X size={14} />
                      </IconButton>
                    </div>
                  ))
              ) : (
                <p className="quiet-note">
                  Save a line you want to come back to. Use the bookmark button
                  while reading.
                </p>
              )}
            </div>
          )}
        </div>
      )}
      <div className="sidebar-bottom">
        <button
          className="nav-item"
          onClick={() => {
            setDrawer(false);
            openModal(isGuest ? "join" : "notes");
          }}
        >
          <Notebook />
          My notes <span className="count">{notes.length}</span>
        </button>
        <button
          className="nav-item"
          onClick={() => {
            setDrawer(false);
            if (isGuest) requestAccount();
            else openModal("account");
          }}
        >
          <Leaf />
          {account?.displayName || "Guest reader · Sign in"}
        </button>
        {syncMessage && (
          <p className="quiet-note" role="status">
            {syncMessage}
          </p>
        )}
        <button
          className="install-link"
          onClick={() => {
            if (isGuest) requestAccount();
            else void logout();
          }}
        >
          {isGuest ? "Sign in or create an account" : "Sign out"}
        </button>
        <button
          className="nav-item add-book"
          onClick={() => openModal(isGuest ? "join" : "import")}
        >
          <Plus />
          Add a book
        </button>
        {account?.role === "admin" && (
          <button className="nav-item" onClick={() => openModal("publish")}>
            <UploadSimple />
            Publish a book
          </button>
        )}
        <div className="sidebar-foot">
          <span>A little time for yourself.</span>
          <IconButton label="Themes" onClick={() => openModal("themes")}>
            <Palette />
          </IconButton>
          {look !== "studio" && <IconButton label={theme === "night" ? "Use paper theme" : "Use night theme"} onClick={() => setTheme(theme === "night" ? "paper" : "night")}>{theme === "night" ? <Sun /> : <Moon />}</IconButton>}
        </div>
        <button
          className="install-link"
          onClick={() => {
            if (prompt.current) prompt.current.prompt();
            else openModal("install");
          }}
        >
          <DeviceMobile size={16} />
          {installed ? "Pagechime is installed" : "Take Pagechime with you"}
          <ArrowRight size={14} />
        </button>
      </div>
    </>
  );
  const voiceChoices = modal === "voices" && (
    <p className="muted voice-intro">{humanizeVoiceLabel(currentBook?.voice) || "This book uses its supplied audio."}</p>
  );
  const libraryMenu = (
    <button
      type="button"
      aria-label="Open library menu"
      aria-haspopup="dialog"
      aria-expanded={drawer}
      className="icon-button mobile-menu"
      onClick={() => setDrawer(true)}
    >
      <List />
    </button>
  );
  return (
    <MotionConfig reducedMotion="user">
      {modal === "join" && (
        <Modal title="Keep your place" onClose={() => setModal("")}>
          <p>
            Guests can read and listen. Sign in or create an account to save
            bookmarks, notes, reading progress and offline books.
          </p>
          <button className="primary-button" onClick={requestAccount}>
            Sign in or create an account <ArrowRight />
          </button>
          <p className="quiet-note">
            Your guest reading place lasts only for this visit. Sign in to add
            your own books.
          </p>
        </Modal>
      )}
      {modal === "themes" && <ThemePicker onClose={() => setModal("")} />}
      {modal === "account" && !isGuest && (
        <Modal title="Your reading account" onClose={() => setModal("")}>
          <AccountPanel />
        </Modal>
      )}
      {modal === "notes" && !isGuest && (
        <Modal
          title="Your notes"
          onClose={() => {
            setModal("");
            setEditingNote(null);
            setNoteText("");
            setNoteDraft(null);
          }}
          wide
        >
          <p className="quiet-note">A thought to keep, just for you.</p>
          {(p.book || editingNote) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!noteText.trim()) return;
                const n: ReaderNote = editingNote
                  ? { ...editingNote, body: noteText.trim() }
                  : {
                      id: crypto.randomUUID(),
                      bookId: p.book!.id,
                      chapter: p.chapter,
                      page: p.page,
                      time: p.time,
                      body: noteText.trim(),
                      created: Date.now(),
                      ...(noteDraft || {}),
                      kind: "note",
                    };
                const next = [n, ...notes.filter((x) => x.id !== n.id)];
                if (!writeSaved("notes", next)) {
                  notify(
                    "Your note could not be saved. Your text is still here.",
                  );
                  return;
                }
                setNotes(next);
                setNoteText("");
                setEditingNote(null);
                setNoteDraft(null);
                notify("Your thought has been saved.");
              }}
              className="note-form"
            >
              {typeof (noteDraft?.quote || editingNote?.quote) === "string" &&
                (noteDraft?.quote || editingNote?.quote) && (
                  <blockquote className="note-quotation">
                    {noteDraft?.quote || editingNote?.quote}
                  </blockquote>
                )}
              <label>
                {editingNote ? "Edit your note" : `A note on page ${p.page}`}
                <textarea
                  aria-label="Your note"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  maxLength={10000}
                  required
                  rows={4}
                />
              </label>
              <button className="primary-button" type="submit" disabled={!noteText.trim()}>
                Save note
              </button>
              {!noteText.trim() && <p className="quiet-note">Write something to save a note.</p>}
              {editingNote && (
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => {
                    setEditingNote(null);
                    setNoteText("");
                  }}
                >
                  Cancel editing
                </button>
              )}
            </form>
          )}
          <div className="notes-list">
            {notes.length ? (
              notes.map((n) => (
                <article className="note-card" key={n.id}>
                  <small>
                    {books.find((b) => b.id === n.bookId)?.title || "Your book"}{" "}
                    · Page {n.page}
                  </small>
                  {typeof n.quote === "string" &&
                    n.quote &&
                    n.kind !== "highlight" && (
                      <blockquote className="note-quotation">
                        {n.quote}
                      </blockquote>
                    )}
                  {n.kind === "highlight" && (
                    <span className="note-kind">HIGHLIGHT</span>
                  )}
                  <p>{n.body}</p>
                  <div>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => {
                        const b = books.find((b) => b.id === n.bookId);
                        if (b) {
                          open(b);
                          p.load(n.chapter, n.time, false, b);
                          p.setPage(n.page);
                          if (n.segment !== undefined) {
                            writeSaved("view." + n.bookId, "text");
                            writeSaved("follow." + n.bookId, false);
                            writeSaved("progress." + n.bookId, {
                              ...readSaved("progress." + n.bookId, {}),
                              chapter: n.chapter,
                              time: n.time,
                              page: n.page,
                              reading: {
                                chapter: n.chapter,
                                segment: n.segment,
                                offset: n.offset || 0,
                              },
                              updated: Date.now(),
                            });
                          }
                          setReaderKey((k) => k + 1);
                          setModal("");
                        }
                      }}
                    >
                      Open page
                    </button>
                    <button
                      type="button"
                      className="ghost-button"
                      onClick={() => {
                        setEditingNote(n);
                        setNoteText(n.body);
                      }}
                    >
                      Edit note
                    </button>
                    <button
                      type="button"
                      className="danger-button"
                      onClick={() => {
                        const next = notes.filter((x) => x.id !== n.id);
                        writeSaved("notes", next);
                        setNotes(next);
                      }}
                    >
                      Delete note
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <p className="quiet-note">
                {p.book || editingNote
                  ? "No notes yet. Your first one will appear here."
                  : "Open a book and save your first thought here."}
              </p>
            )}
          </div>
        </Modal>
      )}
      <div
        className={`app-shell ${showPlayer ? "has-player" : ""} ${reading ? "is-reading" : ""} ${fullscreen.active ? "focus-reading" : ""}`}
      >
        {drawer && (
          <Modal
            title="Your library"
            className="library-drawer"
            closeLabel="Close library menu"
            onClose={() => setDrawer(false)}
          >
            {sidebar}
          </Modal>
        )}
        <div className="main-shell">
          <header className="topbar">
            <div className="topbar-left"><img src="/icons/pagechime.svg" alt="" width={28} height={28} className="brand-logo" />{reading ? <><button className="topbar-back" aria-label="Library" onClick={showLibrary}><ArrowLeft size={16} /><span>Library</span></button><button className="chapter-trigger" aria-haspopup="dialog" aria-expanded={drawer} onClick={() => setDrawer(true)}><span>{p.book?.chapters[p.chapter]?.title || 'Contents & Bookmarks'}</span> <CaretRight size={14} /></button></> : <button className="topbar-brand" onClick={showLibrary}>Pagechime<span>.</span></button>}</div>
            <div className="topbar-right">
              {!reading && <button className="primary-button topbar-add" onClick={() => openModal(isGuest ? "join" : "import")}><span>+<span className="add-word"> Add book</span></span></button>}
              <IconButton label="Search" onClick={() => openModal("search")}><MagnifyingGlass /></IconButton>
              <IconButton label="Notes" onClick={() => openModal(isGuest ? "join" : "notes")}><Notebook /></IconButton>
              <Link href="/about/" className="icon-button topbar-about" aria-label="How PageChime works" title="How PageChime works"><Info /></Link>
              <IconButton label="Themes" onClick={() => openModal("themes")}><Palette /></IconButton>
              {look === "studio" ? <IconButton label="Night Studio is always dark" onClick={() => notify("Night Studio is always dark. Choose another theme for paper mode.")}><Moon weight="fill" /></IconButton> : <IconButton label={theme === "night" ? "Use paper theme" : "Use night theme"} onClick={() => setTheme(theme === "night" ? "paper" : "night")}>{theme === "night" ? <Sun /> : <Moon />}</IconButton>}
              <details className="account-menu" ref={accountMenu}>
                <summary aria-label="Account menu"><User size={18} /></summary>
                <div onClickCapture={() => closeAccountMenu(true)}>
                  <button onClick={() => isGuest ? requestAccount() : openModal("account")}>Account</button>
                  <Link href="/about/" className="account-menu-link">How it works</Link>
                  <button onClick={() => isGuest ? requestAccount() : void logout()}>{isGuest ? "Sign in" : "Sign out"}</button>
                  {account?.role === "admin" && <button onClick={() => openModal("publish")}>Admin Publish</button>}
                </div>
              </details>
            </div>
          </header>
          <SyncChoice className="sync-banner" />
          <AnimatePresence mode="wait" initial={false}>
            {reading && p.book ? (
              <motion.main
                key="reader"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ duration: 0.2 }}
                className="reader-main"
              >
                {look === "shelf" && wide && !fullscreen.active && p.book.chapters.length > 1 && (
                  <nav className="chapter-rail" aria-label="Chapter list">
                    <strong>{p.book.title}</strong>
                    {p.book.chapters.map((ch, i) => (
                      <button
                        key={i}
                        aria-current={i === p.chapter ? "true" : undefined}
                        onClick={() => {
                          writeSaved("follow." + p.book!.id, true);
                          p.load(i, 0, p.playing);
                          setReaderKey((k) => k + 1);
                        }}
                      >
                        {ch.title}
                      </button>
                    ))}
                  </nav>
                )}
                <Reader
                  key={p.book.id + readerKey}
                  p={p}
                  fullscreen={fullscreen}
                  libraryMenu={narrow && fullscreen.active ? libraryMenu : null}
                  voiceChoices={voiceChoices}
                  onVoiceMenu={(open) => openModal(open ? "voices" : "")}
                  onReadingPosition={reportReadingPosition}
                  addMark={addMark}
                  notes={notes}
                  theme={theme}
                  onTheme={setTheme}
                  onAnnotate={(draft, kind) => {
                    if (isGuest) {
                      openModal("join");
                      return;
                    }
                    if (kind === "note") {
                      setNoteDraft(draft);
                      setEditingNote(null);
                      setNoteText("");
                      openModal("notes");
                      return;
                    }
                    const highlight: ReaderNote = {
                      id: crypto.randomUUID(),
                      bookId: p.book!.id,
                      body: draft.quote,
                      created: Date.now(),
                      kind,
                      ...draft,
                    };
                    const next = [highlight, ...notes];
                    if (!writeSaved("notes", next)) {
                      notify(
                        "Your highlight could not be saved. Please try again.",
                      );
                      return;
                    }
                    setNotes(next);
                    notify("A sentence to keep. Highlight saved.");
                  }}
                  offline={() => offline(p.book!)}
                  offlineLabel={
                    (isGuest ? "Sign in to save offline" : "") ||
                    offlineBusy ||
                    (offlineIds.includes(p.book.id)
                      ? "Remove offline copy"
                      : "Save offline")
                  }
                  isOffline={offlineIds.includes(p.book.id)}
                />
              </motion.main>
            ) : (
              <motion.main
                className="library-main"
                key="library"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25 }}
              >
                <div className="library-intro">
                  <div>
                    <h1>{headline[0]} <em>{headline[1]}</em></h1>
                  </div>
                  <div className="intro-ornament" aria-hidden="true">
                    <svg viewBox="0 0 160 160">
                      <path
                        d="M27 133C62 89 63 52 128 25M68 90C31 82 35 54 35 54c35-3 49 7 44 26M93 61c-3-28 9-42 9-42s24 19 12 32M54 111c41 8 60-8 60-8S86 84 65 97"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.2"
                      />
                      <circle cx="112" cy="124" r="3" />
                    </svg>
                  </div>
                </div>
                <div className="section-heading">
                  <div>
                    <h2>On your bookshelf</h2>
                    <span>
                      {shelfBooks.length}{" "}
                      {shelfBooks.length === 1 ? "book" : "books"} · Yours to
                      get lost in
                    </span>
                  </div>
                  <IconButton
                    label="Refresh library"
                    onClick={() => {
                      attachFailures.current.forEach(id => attaching.current.delete(id));
                      attachFailures.current.clear();
                      void loadBooks(); setJobError(""); setJobRefresh(n => n + 1);
                    }}
                  >
                    <ArrowClockwise size={18} />
                  </IconButton>
                  <button
                    className="text-button"
                    onClick={() => openModal(isGuest ? "join" : "import")}
                  >
                    <Plus size={17} />
                    Add a book
                  </button>
                </div>
                {boot || !restored ? (
                  <div
                    className="book-skeleton"
                    role="status"
                    aria-label="Loading library"
                  >
                    <span />
                    <div>
                      <i />
                      <i />
                      <i />
                    </div>
                  </div>
                ) : error ? (
                  <div className="error-box" role="alert">
                    <h3>Let’s try opening that again.</h3>
                    <p>{error}</p>
                    <button className="primary-button" onClick={loadBooks}>
                      Retry library
                    </button>
                  </div>
                ) : shelfBooks.length ? (
                  <div className="book-grid">
                    {shelfBooks.map((b, i) => {
                      const saved = readSaved<Progress | null>(
                        "progress." + b.id,
                        null,
                      );
                      const progress = saved;
                      const percent = progress
                        ? savedPlacePercent(b, progress, readSaved("follow." + b.id, !progress.reading))
                        : 0;
                      const bookJobs = (jobsOwner.current === account?.id ? jobs : []).filter(j => j.bookId === b.id).sort((a, z) => z.createdAt.localeCompare(a.createdAt));
                      const inProgress = bookJobs.find(activeJob);
                      const job = inProgress ?? bookJobs[0];
                      const stored = b.local ? versions[b.id] : undefined;
                      const editions = stored?.editions ?? [];
                      const edition = editions.find(e => e.id === stored?.activeEditionId);
                      const hasAudio = b.chapters.some(c => !!c.audio);
                      const voice = hasAudio ? humanizeVoiceLabel(b.voice) : "";
                      const attachingAudio = job?.status === "ready" && b.local &&
                        !(stored && knowsEdition(stored, job.id)) && !attachFailures.current.has(job.id);
                      return (
                        <motion.article
                          className={`featured-book ${i ? "secondary-book" : ""}`}
                          key={b.id}
                          initial={{ opacity: 0, y: 15 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: i * 0.06, duration: 0.35 }}
                        >
                          <div
                            className="cover-stage"
                            onClick={() => open(b, false)}
                          >
                            <div className="cover-shadow" />
                            <motion.div
                              whileHover={{ rotate: -3, y: -7 }}
                              transition={spring}
                            >
                              <Cover book={b} />
                            </motion.div>
                          </div>
                          <div className="featured-info">
                            <h3>{b.title}</h3>
                            <p className="book-author">{b.author}</p>
                            <div className="book-metadata"><span>{b.chapters.length} {b.chapters.length === 1 ? "chapter" : "chapters"}</span><span>{hasAudio ? listeningLength(b.duration) : "Text only"}</span>{voice && <span>{voice}</span>}</div>
                            {editions.length > 1 && edition && <div className="edition-controls">
                              <select aria-label={`Voice for ${b.title}`} value={edition.id} onChange={e => switchVersion(b.id, e.target.value)}>{editions.map(x => <option key={x.id} value={x.id}>{humanizeVoiceLabel(x.label)}</option>)}</select>
                              <button type="button" className="ghost-button" onClick={() => deleteVersion(b, edition)}>Remove version</button>
                            </div>}
                            {job && (inProgress || attachingAudio || (b.local && job.status === "failed")) && <div className="narration-progress" role="status">
                              <span>{jobStatus(job)}</span>
                              <progress aria-label="Audiobook progress" max="100" value={job.progressPct} />
                            </div>}
                            {progress && (
                              <div className="library-progress">
                                <div>
                                  <span>Progress</span>
                                  <span>{Math.round(percent)}%</span>
                                </div>
                                <progress max="100" value={percent} />
                              </div>
                            )}
                            <div className="book-actions">
                              <div className="book-actions-main">
                                <button type="button" className="primary-button" onClick={() => open(b, false)}>
                                  {progress ? "Continue" : "Read"} <ArrowRight size={18} />
                                </button>
                                {hasAudio && <button type="button" className="round-play" aria-label={`Listen to ${b.title}`} onClick={() => open(b, true)}>
                                  <Play weight="fill" />
                                </button>}
                                {b.local && <IconButton label={`Remove ${b.title}`} className="danger" onClick={() => removeBook(b)}><Trash /></IconButton>}
                              </div>
                              {b.local && !inProgress && !attachingAudio && b.chapters.some(c => c.segments.some(s => s.text.trim())) && (
                                <button type="button" className="secondary-button generate-audio" onClick={() => void openAudioDialog(b, job?.status === "failed" ? { voice: job.voicePreset } : undefined)}>
                                  {refusedBooks.includes(b.id) || job?.status === "failed" ? "Try again" : hasAudio ? "Add another voice" : "Create audio"}
                                </button>
                              )}
                            </div>
                          </div>
                        </motion.article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="empty-library">
                    <BookOpen size={48} weight="thin" />
                    <h3>Your library is empty.</h3>
                    <button
                      className="primary-button"
                      onClick={() => openModal(isGuest ? "join" : "import")}
                    >
                      <Plus />
                      Add your first book
                    </button>
                  </div>
                )}
                {jobError && <p role="status" className="job-message">{jobError}</p>}
                {sharedNext && (
                  <button
                    className="secondary-button"
                    onClick={() => void moreSharedBooks()}
                    disabled={sharedBusy}
                  >
                    {sharedBusy ? "Loading books…" : "More shared books"}
                  </button>
                )}
                <footer className="library-footer"><Link href="/about/">Technologies, Storage &amp; Database →</Link></footer>
              </motion.main>
            )}
          </AnimatePresence>
        </div>
        {showPlayer && <Player p={p} reading={reading} onOpen={showReader} />}
        {reading && p.book && !p.book.chapters.some(c => !!c.audio) && jobs.some(j => j.bookId === p.book!.id && activeJob(j)) && <div className="audio-status" role="status">Generating audio…</div>}
        <AnimatePresence>
          {notice && (
            <motion.div
              role="status"
              aria-live="polite"
              className="toast"
              initial={{ opacity: 0, y: 12, x: "-50%" }}
              animate={{ opacity: 1, y: 0, x: "-50%" }}
              exit={{ opacity: 0, y: 8, x: "-50%" }}
            >
              <Check size={17} />
              {notice}
            </motion.div>
          )}
        </AnimatePresence>
        {modal === "import" && !isGuest && (
          <AddBookWizard
            onClose={() => setModal("")}
            onImported={(b, generating, stay) => {
              objects.current.push(b.pdf, ...(b.cover ? [b.cover] : []), ...b.chapters.map((c) => c.audio));
              setBooks((x) => [...x.filter(book => book.id !== b.id), b]);
              if (!stay) setModal("");
              if (generating) { setJobRefresh(n => n + 1); showLibrary(); }
              else open(b, b.chapters.some(c => !!c.audio));
              notify("Your book is on the shelf.");
            }}
          />
        )}
        {audioDialog && !isGuest && (
          <CreateAudioDialog
            key={audioDialog.bookId}
            title={audioDialog.title}
            source={audioDialog.source}
            initial={audioDialog.initial}
            note={capacity?.free === 0 ? "All resources are currently in use. You can keep reading and create audio later." : undefined}
            onCreate={(request) => createAudio(audioDialog.bookId, audioDialog.source, request)}
            onClose={() => setAudioDialog(null)}
          />
        )}
        {modal === "publish" && account?.role === "admin" && (
          <SharedBookUpload
            onClose={() => setModal("")}
            onPublished={(book) => {
              setBooks((bs) => [
                ...bs.filter((b) => b.id !== book.id),
                validateBook(book),
              ]);
              setModal("");
              notify("Your book is published to the shared library.");
            }}
          />
        )}
        {modal === "search" && (
          <SearchModal
            books={books}
            onClose={() => setModal("")}
            onSelect={(b, i, t) => {
              showReader();
              p.open(b);
              writeSaved("follow." + b.id, true);
              p.load(i, t, false, b);
              setReaderKey((k) => k + 1);
              setModal("");
            }}
          />
        )}
        {modal === "help" && (
          <Modal title="A little reading room" onClose={() => setModal("")}>
            <div className="help-copy">
              <p>
                Read the clean text or switch to the original PDF. Turn on
                Follow audio in the Voice menu to keep your passage and page
                with the narrator. Books with word timings also highlight the
                spoken word.
              </p>
              <p>
                Books fill the browser window on phones. Tap Exit to return
                to the regular view. The player’s 10s buttons move back or
                forward ten seconds. Normal listening skips sections marked
                Reference. You can open them from Contents at any time.
              </p>
              <p>
                Use a passage’s play button to listen from there. Select text to
                highlight or make a note. Add bookmarks for thoughts you want to
                return to.
              </p>
              <div className="shortcut-list">
                <span>
                  Play / pause<kbd>Space</kbd>
                </span>
                <span>
                  Previous / next reading page<kbd>← / →</kbd>
                </span>
                <span>
                  Bookmark this moment<kbd>B</kbd>
                </span>
                <span>
                  Find a passage<kbd>⌘ / Ctrl K</kbd>
                </span>
              </div>
              <p className="muted">
                {isGuest
                  ? "You’re reading as a guest. Sign in or create an account to save bookmarks, notes, your reading place and offline books."
                  : "Your bookmarks, notes and reading place are private to your account. Imported book files stay on this device."}
              </p>
            </div>
          </Modal>
        )}
        {modal === "install" && (
          <Modal
            title="A little closer to your next page"
            onClose={() => setModal("")}
          >
            <div className="help-copy">
              <p>
                Install this website from your browser for a full-screen reading
                room.
              </p>
              <p>
                <strong>iPhone or iPad:</strong> Open in Safari, tap Share, then
                Add to Home Screen.
              </p>
              <p>
                <strong>Android or desktop:</strong> Choose Install app or Add
                to Home Screen from the browser menu.
              </p>
              <p className="muted">
                Once installed, open Pagechime from your home screen. Sign in to
                save books for offline reading.
              </p>
            </div>
          </Modal>
        )}
      </div>
    </MotionConfig>
  );
}
/** The play bar at the bottom of the screen. */
function Player({
  p,
  reading,
  onOpen,
}: {
  p: Playback;
  reading: boolean;
  onOpen: () => void;
}) {
  const host = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = host.current,
      shell = element?.closest<HTMLElement>(".app-shell");
    if (!element || !shell) return;
    const measure = () =>
      shell.style.setProperty(
        "--player",
        `${Math.ceil(element.getBoundingClientRect().height)}px`,
      );
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => {
      observer.disconnect();
      shell.style.removeProperty("--player");
    };
  }, []);
  const b = p.book!,
    ch = b.chapters[p.chapter];
  const BookInfo = reading ? "div" : "button";
  const cover = useCoverImage(b);
  return (
    <section ref={host} className="player" aria-label="Audiobook player">
      <BookInfo
        className="player-book"
        onClick={reading ? undefined : onOpen}
        aria-label={reading ? undefined : "Open current book"}
      >
        <div className="mini-cover">
          {cover.src ? (
            <img src={cover.src} alt="" onError={cover.onError} />
          ) : (
            <BookOpen size={24} />
          )}
        </div>
        <div>
          <strong>{b.title}</strong>
          <span>{ch.title}</span>
        </div>
        <AudioBars playing={p.playing} />
      </BookInfo>
      <div className="player-center">
        <div className="playback-buttons">
          <IconButton
            label="Previous audio chapter"
            disabled={p.previousChapter === null}
            onClick={() =>
              p.previousChapter !== null &&
              p.load(p.previousChapter, 0, p.playing)
            }
          >
            <SkipBack size={18} weight="fill" />
          </IconButton>
          <button
            className="skip-button"
            aria-label="Back 10 seconds"
            onClick={() => p.skip(-10)}
          >
            <ArrowCounterClockwise />
            <span>10s</span>
          </button>
          <button
            className={`play-button ${p.loading ? "is-loading" : ""}`}
            aria-label={p.playing ? "Pause narration" : "Play narration"}
            onClick={p.toggle}
          >
            {p.playing ? (
              <Pause weight="fill" size={23} />
            ) : (
              <Play weight="fill" size={23} />
            )}
          </button>
          <button
            className="skip-button"
            aria-label="Forward 10 seconds"
            onClick={() => p.skip(10)}
          >
            <ArrowClockwise />
            <span>10s</span>
          </button>
          <IconButton
            label="Next audio chapter"
            disabled={p.nextChapter === null}
            onClick={() =>
              p.nextChapter !== null && p.load(p.nextChapter, 0, p.playing)
            }
          >
            <SkipForward size={18} weight="fill" />
          </IconButton>
        </div>
        <div className="seek-row">
          <time>{formatTime(p.time)}</time>
          <input
            aria-label="Chapter playback position"
            type="range"
            min="0"
            max={ch.duration || 1}
            step="0.1"
            value={clamp(p.time, 0, ch.duration || 1)}
            onChange={(e) => p.seek(Number(e.target.value))}
            style={
              {
                "--filled": `${(p.time / (ch.duration || 1)) * 100}%`,
              } as React.CSSProperties
            }
          />
          <time>{formatTime(ch.duration)}</time>
        </div>
      </div>
      <div className="player-options">
        <label className="speed-control">
          <span className="sr-only">Playback speed</span>
          <select
            aria-label="Playback speed"
            value={p.rate}
            onChange={(e) => p.setRate(Number(e.target.value))}
          >
            {[0.75, 0.85, 1, 1.15, 1.25, 1.5, 2].map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </select>
        </label>
        <details className="player-more"><summary aria-label="More playback options"><DotsThree size={20} weight="bold" /></summary><div><label className={`timer-control ${p.sleep ? "on" : ""}`}>
          <Clock size={18} />
          <select
            aria-label="Sleep timer"
            value={p.sleep ? "active" : "0"}
            onChange={(e) => {
              if (e.target.value !== "active")
                p.setSleepTimer(Number(e.target.value));
            }}
          >
            <option value="0">Sleep timer</option>
            {p.sleep > 0 && (
              <option value="active">{formatTime(p.sleep)} left</option>
            )}
            {[5, 15, 30, 60].map((m) => (
              <option value={m} key={m}>
                {m} minutes
              </option>
            ))}
            {p.sleep > 0 && <option value="0">Cancel timer</option>}
          </select>
        </label>
        <label className="volume-control">
          <SpeakerHigh size={19} />
          <input
            aria-label="Volume"
            type="range"
            min="0"
            max="1"
            step="0.05"
            defaultValue="1"
            onChange={(e) => p.setVolume(Number(e.target.value))}
          />
        </label></div></details>
      </div>
    </section>
  );
}
/** The search dialog. */
function SearchModal({
  books,
  onClose,
  onSelect,
}: {
  books: Book[];
  onClose: () => void;
  onSelect: (b: Book, i: number, t: number) => void;
}) {
  const [q, setQ] = useState("");
  const results = useMemo(() => {
    if (q.trim().length < 2) return [];
    const found: {
      book: Book;
      chapter: number;
      time: number;
      text: string;
      page: number;
    }[] = [];
    for (const b of books)
      for (const [i, c] of b.chapters.entries())
        for (const s of c.segments)
          if (s.text.toLowerCase().includes(q.toLowerCase())) {
            found.push({
              book: b,
              chapter: i,
              time: s.start,
              text: s.text,
              page: s.page,
            });
            if (found.length >= 30) return found;
          }
    return found;
  }, [q, books]);
  return (
    <Modal title="Find a passage" onClose={onClose} wide>
      <div className="search-field">
        <MagnifyingGlass />
        <input
          autoFocus
          aria-label="Search book text"
          placeholder="A word, a thought, a little inspiration…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div className="search-results">
        {q.length < 2 ? (
          <p className="quiet-note">
            Search the narrated text in your library.
          </p>
        ) : results.length ? (
          results.map((r, i) => (
            <button key={i} onClick={() => onSelect(r.book, r.chapter, r.time)}>
              <span>
                {r.book.title} · Page {r.page}
              </span>
              <p>
                {r.text.slice(0, 240)}
                {r.text.length > 240 ? "…" : ""}
              </p>
              <Headphones size={17} />
            </button>
          ))
        ) : (
          <p className="quiet-note">No passages found. Try a different word.</p>
        )}
      </div>
    </Modal>
  );
}
