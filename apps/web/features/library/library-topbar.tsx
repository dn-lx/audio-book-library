"use client";

// The bar at the top: menu, theme and account.
import Link from "next/link";
import {
  ArrowLeft,
  CaretRight,
  Info,
  MagnifyingGlass,
  Moon,
  Notebook,
  Sun,
  User,
  Palette,
} from "@phosphor-icons/react";
import { type Book, ReaderAccount } from "@audio-book-library/core";
import { ReadingNavigation } from "../../lib/playback";
import { IconButton } from "../../components/icon-button";
import type { Dispatch, SetStateAction, RefObject } from "react";

export function LibraryTopbar({
  reading,
  showLibrary,
  drawer,
  setDrawer,
  p,
  openModal,
  isGuest,
  look,
  notify,
  theme,
  setTheme,
  accountMenu,
  closeAccountMenu,
  requestAccount,
  logout,
  account,
}: {
  reading: boolean;
  showLibrary: () => void;
  drawer: boolean;
  setDrawer: Dispatch<SetStateAction<boolean>>;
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
  openModal: (name: string) => void;
  isGuest: boolean;
  look: "shelf" | "room" | "studio";
  notify: (text: string) => void;
  theme: string;
  setTheme: Dispatch<SetStateAction<string>>;
  accountMenu: RefObject<HTMLDetailsElement | null>;
  closeAccountMenu: (refocus?: boolean) => void;
  requestAccount: () => void;
  logout: () => Promise<void>;
  account: ReaderAccount | null;
}) {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <img
          src="/icons/pagechime.svg"
          alt=""
          width={28}
          height={28}
          className="brand-logo"
        />
        {reading ? (
          <>
            <button
              className="topbar-back"
              aria-label="Library"
              onClick={showLibrary}
            >
              <ArrowLeft size={16} />
              <span>Library</span>
            </button>
            <button
              className="chapter-trigger"
              aria-haspopup="dialog"
              aria-expanded={drawer}
              onClick={() => setDrawer(true)}
            >
              <span>
                {p.book?.chapters[p.chapter]?.title || "Contents & Bookmarks"}
              </span>{" "}
              <CaretRight size={14} />
            </button>
          </>
        ) : (
          <button className="topbar-brand" onClick={showLibrary}>
            Pagechime<span>.</span>
          </button>
        )}
      </div>
      <div className="topbar-right">
        {!reading && (
          <button
            className="primary-button topbar-add"
            onClick={() => openModal(isGuest ? "join" : "import")}
          >
            <span>
              +<span className="add-word"> Add book</span>
            </span>
          </button>
        )}
        <IconButton label="Search" onClick={() => openModal("search")}>
          <MagnifyingGlass />
        </IconButton>
        <IconButton
          label="Notes"
          onClick={() => openModal(isGuest ? "join" : "notes")}
        >
          <Notebook />
        </IconButton>
        <Link
          href="/about/"
          className="icon-button topbar-about"
          aria-label="How PageChime works"
          title="How PageChime works"
        >
          <Info />
        </Link>
        <IconButton label="Themes" onClick={() => openModal("themes")}>
          <Palette />
        </IconButton>
        {look === "studio" ? (
          <IconButton
            label="Night Studio is always dark"
            onClick={() =>
              notify(
                "Night Studio is always dark. Choose another theme for paper mode.",
              )
            }
          >
            <Moon weight="fill" />
          </IconButton>
        ) : (
          <IconButton
            label={theme === "night" ? "Use paper theme" : "Use night theme"}
            onClick={() => setTheme(theme === "night" ? "paper" : "night")}
          >
            {theme === "night" ? <Sun /> : <Moon />}
          </IconButton>
        )}
        <details className="account-menu" ref={accountMenu}>
          <summary aria-label="Account menu">
            <User size={18} />
          </summary>
          <div onClickCapture={() => closeAccountMenu(true)}>
            <button
              onClick={() =>
                isGuest ? requestAccount() : openModal("account")
              }
            >
              Account
            </button>
            <Link href="/about/" className="account-menu-link">
              How it works
            </Link>
            <button
              onClick={() => (isGuest ? requestAccount() : void logout())}
            >
              {isGuest ? "Sign in" : "Sign out"}
            </button>
            {account?.role === "admin" && (
              <button onClick={() => openModal("publish")}>
                Admin Publish
              </button>
            )}
          </div>
        </details>
      </div>
    </header>
  );
}
