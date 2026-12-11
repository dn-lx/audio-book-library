"use client";

// One book on the shelf with its read, listen, offline and voice actions.
import { motion } from "motion/react";
import { ArrowRight, Play, Trash } from "@phosphor-icons/react";
import {
  type Book,
  type Progress,
  listeningLength,
  humanizeVoiceLabel,
  NarrationJob,
  BookEdition,
} from "@audio-book-library/core";
import { jobStatus } from "../narration/job-status";
import { IconButton, spring } from "../../components/icon-button";
import { Cover } from "./book-cover";
import type { VoicePick } from "../../components/voice-picker";

export function ShelfBookCard({
  i,
  b,
  open,
  hasAudio,
  voice,
  editions,
  edition,
  switchVersion,
  deleteVersion,
  job,
  inProgress,
  attachingAudio,
  progress,
  percent,
  removeBook,
  openAudioDialog,
  refusedBooks,
}: {
  i: number;
  b: Book;
  open: (book: Book, autoplay?: boolean) => void;
  hasAudio: boolean;
  voice: string;
  editions: BookEdition[];
  edition: BookEdition | undefined;
  switchVersion: (bookId: string, editionId: string) => void;
  deleteVersion: (book: Book, edition: BookEdition) => void;
  job: NarrationJob;
  inProgress: NarrationJob | undefined;
  attachingAudio: boolean | undefined;
  progress: Progress | null;
  percent: number;
  removeBook: (b: Book) => Promise<void>;
  openAudioDialog: (
    book: Book,
    initial?: VoicePick | undefined,
  ) => Promise<void>;
  refusedBooks: string[];
}) {
  return (
    <motion.article
      className={`featured-book ${i ? "secondary-book" : ""}`}
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: i * 0.06, duration: 0.35 }}
    >
      <div className="cover-stage" onClick={() => open(b, false)}>
        <div className="cover-shadow" />
        <motion.div whileHover={{ rotate: -3, y: -7 }} transition={spring}>
          <Cover book={b} />
        </motion.div>
      </div>
      <div className="featured-info">
        <h3>{b.title}</h3>
        <p className="book-author">{b.author}</p>
        <div className="book-metadata">
          <span>
            {b.chapters.length}{" "}
            {b.chapters.length === 1 ? "chapter" : "chapters"}
          </span>
          <span>{hasAudio ? listeningLength(b.duration) : "Text only"}</span>
          {voice && <span>{voice}</span>}
        </div>
        {editions.length > 1 && edition && (
          <div className="edition-controls">
            <select
              aria-label={`Voice for ${b.title}`}
              value={edition.id}
              onChange={(e) => switchVersion(b.id, e.target.value)}
            >
              {editions.map((x) => (
                <option key={x.id} value={x.id}>
                  {humanizeVoiceLabel(x.label)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="ghost-button"
              onClick={() => deleteVersion(b, edition)}
            >
              Remove version
            </button>
          </div>
        )}
        {job &&
          (inProgress ||
            attachingAudio ||
            (b.local && job.status === "failed")) && (
            <div className="narration-progress" role="status">
              <span>{jobStatus(job)}</span>
              <progress
                aria-label="Audiobook progress"
                max="100"
                value={job.progressPct}
              />
            </div>
          )}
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
            <button
              type="button"
              className="primary-button"
              onClick={() => open(b, false)}
            >
              {progress ? "Continue" : "Read"} <ArrowRight size={18} />
            </button>
            {hasAudio && (
              <button
                type="button"
                className="round-play"
                aria-label={`Listen to ${b.title}`}
                onClick={() => open(b, true)}
              >
                <Play weight="fill" />
              </button>
            )}
            {b.local && (
              <IconButton
                label={`Remove ${b.title}`}
                className="danger"
                onClick={() => removeBook(b)}
              >
                <Trash />
              </IconButton>
            )}
          </div>
          {b.local &&
            !inProgress &&
            !attachingAudio &&
            b.chapters.some((c) => c.segments.some((s) => s.text.trim())) && (
              <button
                type="button"
                className="secondary-button generate-audio"
                onClick={() =>
                  void openAudioDialog(
                    b,
                    job?.status === "failed"
                      ? { voice: job.voicePreset }
                      : undefined,
                  )
                }
              >
                {refusedBooks.includes(b.id) || job?.status === "failed"
                  ? "Try again"
                  : hasAudio
                    ? "Add another voice"
                    : "Create audio"}
              </button>
            )}
        </div>
      </div>
    </motion.article>
  );
}
