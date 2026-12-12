"use client";

// Step 3 of adding a book: narration progress.
import { Check } from "@phosphor-icons/react";
import {
  narrationFailureMessage,
  type NarrationJob,
} from "@audio-book-library/core";
import { stages } from "./wizard-constants";

export function NarrationStep({
  stage,
  job,
  startReading,
  onClose,
}: {
  stage: number;
  job: NarrationJob | null;
  startReading: () => void;
  onClose: () => void;
}) {
  return (
    <>
      <ol className="generation-stages">
        {stages.map(({ status, label }, i) => (
          <li key={status} aria-current={i === stage ? "step" : undefined}>
            {label}
            {(i === 0 || i < stage) && (
              <Check size={14} weight="bold" aria-hidden="true" />
            )}
          </li>
        ))}
      </ol>
      <progress
        aria-label="Audiobook progress"
        max="100"
        value={job?.progressPct ?? 0}
      />
      <p role="status">
        {job?.status === "failed"
          ? narrationFailureMessage(job.error)
          : job?.status === "ready"
            ? "Attaching audio…"
            : `${stages[stage]?.label ?? "Waiting for status"} · ${Math.round(job?.progressPct ?? 0)}%`}
      </p>
      <p className="quiet-note">
        Your audio will appear in the book when it’s ready.
      </p>
      <div className="wizard-actions">
        <button type="button" className="primary-button" onClick={startReading}>
          Start reading now
        </button>
        <button type="button" className="secondary-button" onClick={onClose}>
          Back to library
        </button>
      </div>
    </>
  );
}
