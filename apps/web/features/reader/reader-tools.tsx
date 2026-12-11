"use client";

// The buttons above the page: view, voice, notes, appearance, offline and full screen.
import {
  ArrowsOut,
  ArrowsIn,
  BookmarkSimple,
  BookOpen,
  DownloadSimple,
  FilePdf,
  NotePencil,
  TextAa,
  Waveform,
} from "@phosphor-icons/react";
import {
  ReadingFragment,
  ReadingAppearance,
  ReadingAnchor,
  Chapter,
  Book,
} from "@audio-book-library/core";
import Modal from "../../components/modal";
import { AppearanceDialog } from "./appearance-dialog";
import type { Dispatch, SetStateAction, ReactNode, RefObject } from "react";
import type { AnnotationDraft } from "./types";

export function ReaderTools({
  book,
  mode,
  setMode,
  chapter,
  libraryMenu,
  pdfEdition,
  setPdfEdition,
  voiceChoices,
  onVoiceMenu,
  follow,
  pendingFollow,
  setFollow,
  appearanceOpen,
  setAppearanceOpen,
  appearance,
  setAppearance,
  chooseSurface,
  isGuest,
  first,
  onAnnotate,
  readingChapter,
  offlineLabel,
  offline,
  isOffline,
  bookmark,
  focus,
  toggleFullscreen,
}: {
  book: Book;
  mode: "text" | "pdf";
  setMode: Dispatch<SetStateAction<"text" | "pdf">>;
  chapter: Chapter;
  libraryMenu: ReactNode;
  pdfEdition: string;
  setPdfEdition: Dispatch<SetStateAction<string>>;
  voiceChoices: ReactNode;
  onVoiceMenu: (open: boolean) => void;
  follow: boolean;
  pendingFollow: RefObject<ReadingAnchor | null>;
  setFollow: Dispatch<SetStateAction<boolean>>;
  appearanceOpen: boolean;
  setAppearanceOpen: Dispatch<SetStateAction<boolean>>;
  appearance: ReadingAppearance;
  setAppearance: Dispatch<SetStateAction<ReadingAppearance>>;
  chooseSurface: (surface: "paper" | "sepia" | "night") => void;
  isGuest: boolean;
  first: ReadingFragment;
  onAnnotate: (draft: AnnotationDraft, kind: "note" | "highlight") => void;
  readingChapter: number;
  offlineLabel: string;
  offline: () => void;
  isOffline: boolean;
  bookmark: () => void;
  focus: boolean;
  toggleFullscreen: () => Promise<void>;
}) {
  return (
    <div className="ebook-tools">
      {book.pdf && (
        <div className="view-switch" aria-label="Reading view">
          <button
            aria-pressed={mode === "text"}
            className={mode === "text" ? "active" : ""}
            onClick={() => setMode("text")}
            disabled={!chapter.segments.length}
          >
            <BookOpen size={16} />
            Reading
          </button>
          {book.pdf && (
            <button
              aria-pressed={mode === "pdf"}
              aria-label="Original PDF"
              className={mode === "pdf" ? "active" : ""}
              onClick={() => setMode("pdf")}
            >
              <FilePdf size={16} />
              {libraryMenu ? "PDF" : "Original PDF"}
            </button>
          )}
        </div>
      )}
      {book.pdf &&
        mode === "pdf" &&
        book.editions?.some((e) => e.kind === "pdf") && (
          <label className="edition-choice">
            Edition
            <select
              aria-label="PDF edition"
              value={pdfEdition}
              onChange={(e) => setPdfEdition(e.target.value)}
            >
              {!book.editions.some(
                (e) => e.kind === "pdf" && e.url === book.pdf,
              ) && <option value={book.pdf}>Page-matched PDF</option>}
              {book.editions
                .filter((e) => e.kind === "pdf")
                .map((e) => (
                  <option key={e.url} value={e.url}>
                    {e.label}
                  </option>
                ))}
            </select>
          </label>
        )}
      <div className="ebook-tool-actions">
        {(book.alternateNarration ||
          Object.keys(book.preparedNarrations || {}).length > 0) && (
          <button
            className="voice-menu-button"
            aria-label="Choose narration voice"
            aria-haspopup="dialog"
            aria-expanded={!!voiceChoices}
            onClick={() => onVoiceMenu(true)}
          >
            <Waveform size={16} />
            <span>Voice</span>
          </button>
        )}
        {!!chapter.segments.length && !!book.chapters.some((c) => c.audio) && (
          <button
            className="ebook-follow"
            aria-label="Follow audio"
            aria-pressed={follow}
            disabled={!chapter.segments.length}
            onClick={() => {
              pendingFollow.current = null;
              setFollow(!follow);
            }}
          >
            Follow audio <span>{follow ? "On" : "Off"}</span>
          </button>
        )}
        {voiceChoices && (
          <Modal
            title="A voice to read with"
            onClose={() => onVoiceMenu(false)}
          >
            {voiceChoices}
          </Modal>
        )}
        <button
          className="appearance-trigger"
          aria-label="Reading appearance"
          aria-haspopup="dialog"
          aria-expanded={appearanceOpen}
          onClick={() => setAppearanceOpen(true)}
        >
          <TextAa size={23} />
          <span>Appearance</span>
        </button>
        {appearanceOpen && (
          <AppearanceDialog
            setAppearanceOpen={setAppearanceOpen}
            appearance={appearance}
            setAppearance={setAppearance}
            chooseSurface={chooseSurface}
          />
        )}
        {mode === "text" && !isGuest && first && (
          <button
            className="ebook-note"
            aria-label="Make a note"
            title="Make a note"
            onClick={() => {
              const seg = chapter.segments[first.segment];
              onAnnotate(
                {
                  quote: first.text,
                  chapter: readingChapter,
                  page: seg.page,
                  time: seg.start,
                  segment: first.segment,
                  offset: first.start,
                  endSegment: first.segment,
                  endOffset: first.end,
                },
                "note",
              );
            }}
          >
            <NotePencil size={16} /> <span>Make a note</span>
          </button>
        )}
        <button
          className="icon-button ebook-download"
          aria-label={offlineLabel}
          title={offlineLabel}
          onClick={offline}
          disabled={
            offlineLabel.startsWith("Saving") ||
            offlineLabel.startsWith("Starting")
          }
          aria-pressed={isOffline}
        >
          <DownloadSimple /> <span>{offlineLabel}</span>
        </button>
        <div className="ebook-actions">
          <button
            className="icon-button"
            aria-label="Bookmark this moment"
            title="Bookmark this moment"
            onClick={bookmark}
          >
            <BookmarkSimple />
          </button>
          <button
            className="fullscreen-button"
            aria-label={focus ? "Exit fullscreen" : "Enter fullscreen"}
            aria-pressed={focus}
            onClick={() => void toggleFullscreen()}
          >
            {focus ? <ArrowsIn /> : <ArrowsOut />}
            <span>{focus ? "Exit" : "Fullscreen"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
