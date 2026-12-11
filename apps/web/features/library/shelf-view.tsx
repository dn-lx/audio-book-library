"use client";

// The bookshelf page: heading, notices and all the books.
import Link from "next/link";
import { motion } from "motion/react";
import { BookOpen, Plus, ArrowClockwise } from "@phosphor-icons/react";
import {
  type Book,
  type Progress,
  knowsEdition,
  humanizeVoiceLabel,
  ReaderAccount,
  NarrationJob,
  BookEdition,
} from "@audio-book-library/core";
import { savedPlacePercent } from "../../lib/saved-percent";
import { activeJob } from "../narration/job-status";
import { IconButton } from "../../components/icon-button";
import { ShelfBookCard } from "./shelf-book-card";
import type { RefObject, Dispatch, SetStateAction } from "react";
import type { StoredBook } from "../../lib/storage";
import type { VoicePick } from "../../components/voice-picker";

export function ShelfView({
  headline,
  shelfBooks,
  attachFailures,
  attaching,
  loadBooks,
  setJobError,
  setJobRefresh,
  openModal,
  isGuest,
  boot,
  restored,
  error,
  readSaved,
  jobsOwner,
  account,
  jobs,
  versions,
  open,
  switchVersion,
  deleteVersion,
  removeBook,
  openAudioDialog,
  refusedBooks,
  jobError,
  sharedNext,
  moreSharedBooks,
  sharedBusy,
}: {
  headline:
    | readonly ["Read it.", "Or hear it."]
    | readonly ["Pick up", "where you left off."]
    | readonly ["Your listening", "queue."];
  shelfBooks: Book[];
  attachFailures: RefObject<Set<string>>;
  attaching: RefObject<Set<string>>;
  loadBooks: () => Promise<void>;
  setJobError: Dispatch<SetStateAction<string>>;
  setJobRefresh: Dispatch<SetStateAction<number>>;
  openModal: (name: string) => void;
  isGuest: boolean;
  boot: boolean;
  restored: boolean;
  error: string;
  readSaved: <T>(key: string, fallback: T) => T;
  jobsOwner: RefObject<string | undefined>;
  account: ReaderAccount | null;
  jobs: NarrationJob[];
  versions: Record<string, StoredBook>;
  open: (book: Book, autoplay?: boolean) => void;
  switchVersion: (bookId: string, editionId: string) => void;
  deleteVersion: (book: Book, edition: BookEdition) => void;
  removeBook: (b: Book) => Promise<void>;
  openAudioDialog: (
    book: Book,
    initial?: VoicePick | undefined,
  ) => Promise<void>;
  refusedBooks: string[];
  jobError: string;
  sharedNext: string | null;
  moreSharedBooks: () => Promise<void>;
  sharedBusy: boolean;
}) {
  return (
    <motion.main
      className="library-main"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25 }}
    >
      <div className="library-intro">
        <div>
          <h1>
            {headline[0]} <em>{headline[1]}</em>
          </h1>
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
            {shelfBooks.length} {shelfBooks.length === 1 ? "book" : "books"} ·
            Yours to get lost in
          </span>
        </div>
        <IconButton
          label="Refresh library"
          onClick={() => {
            attachFailures.current.forEach((id) =>
              attaching.current.delete(id),
            );
            attachFailures.current.clear();
            void loadBooks();
            setJobError("");
            setJobRefresh((n) => n + 1);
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
            const saved = readSaved<Progress | null>("progress." + b.id, null);
            const progress = saved;
            const percent = progress
              ? savedPlacePercent(
                  b,
                  progress,
                  readSaved("follow." + b.id, !progress.reading),
                )
              : 0;
            const bookJobs = (jobsOwner.current === account?.id ? jobs : [])
              .filter((j) => j.bookId === b.id)
              .sort((a, z) => z.createdAt.localeCompare(a.createdAt));
            const inProgress = bookJobs.find(activeJob);
            const job = inProgress ?? bookJobs[0];
            const stored = b.local ? versions[b.id] : undefined;
            const editions = stored?.editions ?? [];
            const edition = editions.find(
              (e) => e.id === stored?.activeEditionId,
            );
            const hasAudio = b.chapters.some((c) => !!c.audio);
            const voice = hasAudio ? humanizeVoiceLabel(b.voice) : "";
            const attachingAudio =
              job?.status === "ready" &&
              b.local &&
              !(stored && knowsEdition(stored, job.id)) &&
              !attachFailures.current.has(job.id);
            return (
              <ShelfBookCard
                key={b.id}
                i={i}
                b={b}
                open={open}
                hasAudio={hasAudio}
                voice={voice}
                editions={editions}
                edition={edition}
                switchVersion={switchVersion}
                deleteVersion={deleteVersion}
                job={job}
                inProgress={inProgress}
                attachingAudio={attachingAudio}
                progress={progress}
                percent={percent}
                removeBook={removeBook}
                openAudioDialog={openAudioDialog}
                refusedBooks={refusedBooks}
              />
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
      {jobError && (
        <p role="status" className="job-message">
          {jobError}
        </p>
      )}
      {sharedNext && (
        <button
          className="secondary-button"
          onClick={() => void moreSharedBooks()}
          disabled={sharedBusy}
        >
          {sharedBusy ? "Loading books…" : "More shared books"}
        </button>
      )}
      <footer className="library-footer">
        <Link href="/about/">Technologies, Storage &amp; Database →</Link>
      </footer>
    </motion.main>
  );
}
