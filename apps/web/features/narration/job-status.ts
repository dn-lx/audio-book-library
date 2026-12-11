// Texts and checks for audio jobs, and the client that asks the server about them.

import { narrationFailureMessage, readerClient, ReaderApiError, type NarrationJob } from "@audio-book-library/core";

export const api = readerClient("/api/reader");
export const activeJob = (job: NarrationJob) => ["queued", "synthesizing", "aligning", "packaging"].includes(job.status);

export function jobStatus(job: NarrationJob) {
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

export const progressUnavailable = "Audio progress unavailable.";
export const attachFailed = "Could not attach audio. Refresh the library to retry.";

/** Server's message for a refused job (new backend sends a code); otherwise the generic text. */
export const jobErrorText = (e: unknown, fallback: string) =>
  e instanceof ReaderApiError && e.code ? e.message : fallback;
