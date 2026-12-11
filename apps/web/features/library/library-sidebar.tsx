"use client";

// The side menu: library, search, chapters and bookmarks.
import {
  ArrowRight,
  BookOpen,
  BookmarkSimple,
  CaretRight,
  Leaf,
  MagnifyingGlass,
  Moon,
  Notebook,
  Plus,
  Sun,
  UploadSimple,
  X,
  DeviceMobile,
  Palette,
} from "@phosphor-icons/react";
import {
  type Book,
  type Bookmark,
  formatTime,
  listeningLength,
  ReaderAccount,
} from "@audio-book-library/core";
import { type ReaderNote } from "@audio-book-library/core";
import { ReadingNavigation } from "../../lib/playback";
import { AudioBars } from "../player/player";
import { IconButton } from "../../components/icon-button";
import type { Dispatch, SetStateAction, RefObject } from "react";

export function LibrarySidebar({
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
}: {
  showLibrary: () => void;
  reading: boolean;
  shelfBooks: Book[];
  openModal: (name: string) => void;
  p: {
    clock: () => number;
    readingRequest: (ReadingNavigation & { id: number; bookId: string }) | null;
    book: Book | null;
    chapter: number;
    previousChapter: number | null;
    nextChapter: number | null;
    time: number;
    page: number;
    setPage: (value: number) => void;
    playing: boolean;
    loading: boolean;
    failed: boolean;
    rate: number;
    sleep: number;
    load: (
      index: number,
      position?: number,
      autoplay?: boolean,
      newBook?: Book | undefined,
      reading?: ReadingNavigation | undefined,
    ) => void;
    toggle: () => void;
    seek: (t: number) => void;
    skip: (seconds: number) => void;
    open: (b: Book, autoplay?: boolean) => void;
    close: () => void;
    setRate: (value: number) => void;
    setSleepTimer: (minutes: number) => void;
    pause: () => void | undefined;
    setVolume: (v: number) => void;
  };
  tab: "chapters" | "marks";
  setTab: Dispatch<SetStateAction<"chapters" | "marks">>;
  writeSaved: (key: string, value: unknown, silent?: boolean) => boolean;
  setReaderKey: Dispatch<SetStateAction<number>>;
  setDrawer: Dispatch<SetStateAction<boolean>>;
  bookmarks: Bookmark[];
  readSaved: <T>(key: string, fallback: T) => T;
  setBookmarks: Dispatch<SetStateAction<Bookmark[]>>;
  isGuest: boolean;
  notes: ReaderNote[];
  requestAccount: () => void;
  account: ReaderAccount | null;
  syncMessage: string;
  logout: () => Promise<void>;
  look: "shelf" | "room" | "studio";
  theme: string;
  setTheme: Dispatch<SetStateAction<string>>;
  prompt: RefObject<(Event & { prompt: () => Promise<void> }) | null>;
  installed: boolean;
}) {
  return (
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
          {look !== "studio" && (
            <IconButton
              label={theme === "night" ? "Use paper theme" : "Use night theme"}
              onClick={() => setTheme(theme === "night" ? "paper" : "night")}
            >
              {theme === "night" ? <Sun /> : <Moon />}
            </IconButton>
          )}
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
}
