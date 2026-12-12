"use client";

// Step 1 of adding a book: choose where the text comes from.
import { FilePdf, FileText } from "@phosphor-icons/react";
import { AUDIO_WORD_LIMIT } from "@audio-book-library/core";
import { type StoredBook } from "../../lib/storage";
import FileDropzone from "../../components/file-dropzone";
import { GITHUB_HINT, githubParts } from "./book-source-readers";
import { sources } from "./wizard-constants";
import type { Dispatch, SetStateAction, RefObject } from "react";

export function SourceStep({
  tab,
  busy,
  setRecord,
  setTab,
  setError,
  githubInput,
  github,
  githubError,
  setGithub,
  setGithubError,
  textFile,
  setTextFile,
  setText,
  text,
  pdf,
  setPdf,
  prepare,
}: {
  tab: "github" | "text" | "pdf";
  busy: boolean;
  setRecord: Dispatch<SetStateAction<StoredBook | null>>;
  setTab: Dispatch<SetStateAction<"github" | "text" | "pdf">>;
  setError: Dispatch<SetStateAction<string>>;
  githubInput: RefObject<HTMLInputElement | null>;
  github: string;
  githubError: string;
  setGithub: Dispatch<SetStateAction<string>>;
  setGithubError: Dispatch<SetStateAction<string>>;
  textFile: File | null;
  setTextFile: Dispatch<SetStateAction<File | null>>;
  setText: Dispatch<SetStateAction<string>>;
  text: string;
  pdf: File | null;
  setPdf: Dispatch<SetStateAction<File | null>>;
  prepare: () => Promise<void>;
}) {
  return (
    <>
      <div className="source-cards" role="group" aria-label="Source type">
        {sources.map(({ id, label, hint, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-label={label}
            aria-describedby={`source-${id}-hint`}
            aria-pressed={tab === id}
            disabled={busy}
            onClick={() => {
              if (tab !== id) setRecord(null);
              setTab(id);
              setError("");
            }}
          >
            <Icon size={20} aria-hidden="true" />
            <strong>{label}</strong>
            <small id={`source-${id}-hint`}>{hint}</small>
          </button>
        ))}
      </div>
      {tab === "github" && (
        <>
          <label>
            GitHub URL
            <input
              ref={githubInput}
              id="github-url"
              inputMode="url"
              value={github}
              aria-invalid={!!githubError}
              aria-describedby={githubError ? "github-error" : undefined}
              onChange={(e) => {
                setGithub(e.target.value);
                setRecord(null);
                setGithubError("");
              }}
              onBlur={() => {
                if (github.trim() && !githubParts(github))
                  setGithubError(GITHUB_HINT);
              }}
              placeholder="https://github.com/owner/repository"
            />
          </label>
          {githubError && (
            <p id="github-error" className="field-error" role="alert">
              {githubError}
            </p>
          )}
        </>
      )}
      {tab === "text" && (
        <>
          <FileDropzone
            label="Upload text"
            hint="Choose a .md or .txt file, or drop it here"
            accept=".md,.txt,text/plain,text/markdown"
            file={textFile}
            onFile={(file) => {
              setTextFile(file);
              setRecord(null);
              if (file) setText("");
            }}
            icon={<FileText size={24} />}
          />
          <label>
            Paste text
            <textarea
              rows={7}
              value={text}
              aria-describedby="markdown-hint"
              onChange={(e) => {
                setText(e.target.value);
                setTextFile(null);
                setRecord(null);
              }}
            />
          </label>
          <p id="markdown-hint" className="quiet-note">
            Use # for the book title and ## to start each chapter. Audio
            supports up to {AUDIO_WORD_LIMIT.toLocaleString("en-US")} words.
          </p>
        </>
      )}
      {tab === "pdf" && (
        <FileDropzone
          label="Book PDF"
          hint="Choose a PDF file, or drop it here"
          accept=".pdf,application/pdf"
          file={pdf}
          onFile={(file) => {
            setPdf(file);
            setRecord(null);
          }}
          icon={<FilePdf size={24} />}
        />
      )}
      <div className="wizard-actions">
        <button
          type="button"
          className="primary-button"
          disabled={busy}
          onClick={() => void prepare()}
        >
          {busy ? "Opening…" : "Continue"}
        </button>
      </div>
    </>
  );
}
