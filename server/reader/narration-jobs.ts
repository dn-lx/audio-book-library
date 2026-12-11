// Shapes, allowed values and refusal messages of audio (narration) jobs.

import { narrationFailureMessage } from "../../packages/core/src/reader-account.ts";
import { json } from "./http.ts";

export type JobRow = {
  id: string;
  account_id: string;
  book_id: string;
  title: string;
  author: string;
  engine: string;
  voice_preset: string | null;
  source_json: unknown;
  status: string;
  progress_pct: number;
  current_chapter: string;
  worker_kind: string | null;
  error: string | null;
  result_zip_path: string | null;
  char_count: number;
  quoted_usd: number | string;
  charged_usd: number | string;
  engine_used: string | null;
  created_at: string;
  updated_at: string;
};
export const jobFields =
  "id,account_id,book_id,title,author,engine,voice_preset,status,progress_pct,current_chapter,worker_kind,error,result_zip_path,char_count,quoted_usd,charged_usd,engine_used,created_at,updated_at";
export const presentJob = (r: JobRow) => ({
  id: r.id,
  bookId: r.book_id,
  title: r.title,
  author: r.author,
  engine: r.engine,
  ...(r.voice_preset != null ? { voicePreset: r.voice_preset } : {}),
  status: r.status,
  progressPct: r.progress_pct,
  currentChapter: r.current_chapter,
  ...(r.worker_kind != null ? { workerKind: r.worker_kind } : {}),
  ...(r.error != null ? { error: narrationFailureMessage(r.error) } : {}),
  charCount: r.char_count ?? 0,
  quotedUsd: Number(r.quoted_usd ?? 0),
  chargedUsd: Number(r.charged_usd ?? 0),
  ...(r.engine_used != null ? { engineUsed: r.engine_used } : {}),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});
export type EngineRow = {
  id: string;
  label: string;
  voices: { id: string; label: string }[];
  usd_per_10k_chars: number | string;
  text_destination: string;
};
export const workerEngines = ["qwen", "qwen-audio-plus"];
export const statuses = [
  "queued",
  "synthesizing",
  "aligning",
  "packaging",
  "ready",
  "failed",
];

const refusals: Record<string, [number, string]> = {
  busy: [
    429,
    "All resources are currently in use. Your book is saved — please try again later.",
  ],
  active_limit: [
    429,
    "All resources are currently in use. Your book is saved — please try again later.",
  ],
  duplicate_job: [
    409,
    "Audio for this book and voice is already being created.",
  ],
  daily_limit: [
    429,
    "You have reached today's audio creation limit. Your book is saved — please try again tomorrow.",
  ],
  unverified: [
    403,
    "Audio generation needs a verified email sign-in. Your book is saved.",
  ],
  too_long: [
    400,
    "This book is longer than the 5,000 word limit for audio. Your book is saved and you can read it.",
  ],
  bad_engine: [
    400,
    "This voice is not available. Choose another voice. Your book is saved.",
  ],
  price_changed: [
    409,
    "The price for this book has changed. Check the new price and try again. Your book is saved.",
  ],
  insufficient_credit: [
    402,
    "You do not have enough audio credit for this book. Your book is saved.",
  ],
};

export const refuse = (code: string, extra: Record<string, unknown> = {}) =>
  json({ error: refusals[code][1], code, ...extra }, refusals[code][0]);
