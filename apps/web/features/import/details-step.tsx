"use client";

// Step 2 of adding a book: title, author, cover and voice.
import { Check, ImageSquare } from "@phosphor-icons/react";
import {
  type NarrationCapacity,
  type NormalizedBookSource,
  ReaderAccount,
  NarrationEngine,
  NarrationCatalog,
} from "@audio-book-library/core";
import FileDropzone from "../../components/file-dropzone";
import VoicePicker, {
  VoicePick,
  type VoiceRequest,
} from "../../components/voice-picker";
import { coverColors, BUSY_NOTICE } from "./wizard-constants";
import type { Dispatch, SetStateAction } from "react";

export function DetailsStep({
  coverTone,
  coverPreviewUrl,
  title,
  author,
  setTitle,
  setAuthor,
  chapterCount,
  words,
  setCoverTone,
  coverFile,
  setCoverFile,
  source,
  account,
  tooLong,
  canCreate,
  choice,
  tab,
  capacity,
  busy,
  setError,
  setStep,
  save,
  refused,
}: {
  coverTone: number;
  coverPreviewUrl: string;
  title: string;
  author: string;
  setTitle: Dispatch<SetStateAction<string>>;
  setAuthor: Dispatch<SetStateAction<string>>;
  chapterCount: number;
  words: number;
  setCoverTone: Dispatch<SetStateAction<number>>;
  coverFile: File | null;
  setCoverFile: Dispatch<SetStateAction<File | null>>;
  source: NormalizedBookSource | null;
  account: ReaderAccount | null;
  tooLong: string | null;
  canCreate: boolean;
  choice: {
    request: VoiceRequest | null;
    catalog: NarrationCatalog | null;
    loading: boolean;
    failed: boolean;
    reload: () => Promise<void>;
    setPick: Dispatch<SetStateAction<VoicePick>>;
    engine: NarrationEngine | undefined;
    voice: { id: string; label: string } | undefined;
    price: number;
    affordable: boolean;
  };
  tab: "github" | "text" | "pdf";
  capacity: NarrationCapacity | undefined;
  busy: boolean;
  setError: Dispatch<SetStateAction<string>>;
  setStep: Dispatch<SetStateAction<number>>;
  save: (request?: VoiceRequest | undefined) => Promise<void>;
  refused: boolean;
}) {
  return (
    <>
      <div className="cover-studio">
        <div className="cover-preview">
          <div className="book-cover" data-tone={coverTone}>
            {coverPreviewUrl && (
              <img className="cover-image" src={coverPreviewUrl} alt="" />
            )}
            <div className="cover-spine" />
            <div className="cover-name">{title || "Untitled"}</div>
            <div className="cover-rule" />
            <span className="cover-edition">{author}</span>
          </div>
        </div>
        <div className="cover-fields">
          <label>
            Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label>
            Author
            <input value={author} onChange={(e) => setAuthor(e.target.value)} />
          </label>
          <p className="wizard-summary">
            {chapterCount} {chapterCount === 1 ? "chapter" : "chapters"} ·{" "}
            {words.toLocaleString()} words
            {words > 0 &&
              ` · ~${Math.max(1, Math.round(words / 150))} min listen`}
          </p>
          <fieldset className="cover-swatches">
            <legend>Cover colour</legend>
            <div>
              {coverColors.map((color, i) => (
                <label key={color} data-tone={i} title={color}>
                  <input
                    type="radio"
                    name="cover-tone"
                    aria-label={color}
                    checked={coverTone === i}
                    onChange={() => setCoverTone(i)}
                  />
                  {coverTone === i && (
                    <Check size={16} weight="bold" aria-hidden="true" />
                  )}
                </label>
              ))}
            </div>
          </fieldset>
          <FileDropzone
            compact
            maxBytes={5 * 1024 * 1024}
            label="Cover image (optional)"
            hint="PNG, JPEG or WebP"
            accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
            file={coverFile}
            onFile={setCoverFile}
            icon={<ImageSquare size={20} />}
          />
        </div>
      </div>
      {source && account && tooLong && (
        <p className="account-error" role="alert">
          {tooLong}
        </p>
      )}
      {canCreate && <VoicePicker choice={choice} />}
      {!source && tab === "pdf" && (
        <p className="quiet-note">
          This PDF has no selectable text — you can save and read the original
          PDF.
        </p>
      )}
      {canCreate && capacity?.free === 0 && (
        <p className="wizard-slots" role="status">
          {BUSY_NOTICE}
        </p>
      )}
      <div className="wizard-actions">
        <button
          type="button"
          className="secondary-button"
          disabled={busy}
          onClick={() => {
            setError("");
            setStep(1);
          }}
        >
          Back
        </button>
        {canCreate ? (
          <>
            <button
              type="button"
              className="secondary-button"
              disabled={busy}
              onClick={() => void save()}
            >
              Read without audio
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={busy || !choice.request}
              onClick={() => {
                if (choice.request) void save(choice.request);
              }}
            >
              {refused ? "Try again" : "Create Audiobook"}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="primary-button"
            disabled={busy}
            onClick={() => void save()}
          >
            Save &amp; read
          </button>
        )}
      </div>
    </>
  );
}
