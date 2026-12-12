"use client";

// Publishing a shared book: the book details and file pickers.
import type { SharedBookPackage, SharedAsset } from "@audio-book-library/core";
import {
  ArrowUp,
  ArrowDown,
  FilePdf,
  FileText,
  ImageSquare,
  Headphones,
} from "@phosphor-icons/react";
import { sortFiles } from "./upload-drafts";
import type { Dispatch, SetStateAction } from "react";

export function UploadFilesForm({
  busy,
  prepared,
  missing,
  title,
  setTitle,
  change,
  author,
  setAuthor,
  voice,
  setVoice,
  setPdfs,
  pdfs,
  setTemplate,
  setAudio,
  audio,
  cover,
  setCover,
  applyTemplate,
  setError,
}: {
  busy: string;
  prepared: { book: SharedBookPackage; files: SharedAsset[] } | undefined;
  missing: boolean;
  title: string;
  setTitle: Dispatch<SetStateAction<string>>;
  change: () => void;
  author: string;
  setAuthor: Dispatch<SetStateAction<string>>;
  voice: string;
  setVoice: Dispatch<SetStateAction<string>>;
  setPdfs: Dispatch<SetStateAction<File[]>>;
  pdfs: File[];
  setTemplate: Dispatch<SetStateAction<SharedBookPackage | undefined>>;
  setAudio: Dispatch<SetStateAction<File[]>>;
  audio: File[];
  cover: File | null;
  setCover: Dispatch<SetStateAction<File | null>>;
  applyTemplate: (b: SharedBookPackage) => void;
  setError: Dispatch<SetStateAction<string>>;
}) {
  return (
    <fieldset disabled={!!busy || !!prepared} hidden={!!prepared}>
      <div className="form-columns">
        <label>
          Book title
          <input
            required
            aria-invalid={missing && !title.trim()}
            maxLength={180}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              change();
            }}
          />
        </label>
        <label>
          Author
          <input
            required
            aria-invalid={missing && !author.trim()}
            maxLength={180}
            value={author}
            onChange={(e) => {
              setAuthor(e.target.value);
              change();
            }}
          />
        </label>
      </div>
      <label>
        Narrator or voice
        <input
          maxLength={160}
          placeholder="Optional"
          value={voice}
          onChange={(e) => {
            setVoice(e.target.value);
            change();
          }}
        />
      </label>
      <label className="file-picker">
        <FilePdf size={24} />
        <span>
          PDF editions
          <small>Choose 1–8 PDFs. The first is the default edition.</small>
        </span>
        <input
          aria-label="PDF editions"
          type="file"
          accept=".pdf,application/pdf"
          multiple
          onChange={(e) => {
            setPdfs(sortFiles(e.target.files));
            change();
          }}
        />
      </label>
      {!!pdfs.length && (
        <ol className="upload-file-list">
          {pdfs.map((f, i) => (
            <li key={f.name}>
              <span>
                {i === 0 ? "Default: " : ""}
                {f.name}
              </span>
              {i > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPdfs([f, ...pdfs.filter((x) => x !== f)]);
                    setTemplate(undefined);
                    change();
                  }}
                >
                  Make default
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
      <label className="file-picker">
        <Headphones size={24} />
        <span>
          Audio tracks
          <small>One audiobook or numbered parts, in listening order.</small>
        </span>
        <input
          aria-label="Audio tracks"
          type="file"
          accept=".mp3,.m4a,.wav,.ogg,audio/*"
          multiple
          onChange={(e) => {
            setAudio(sortFiles(e.target.files));
            change();
          }}
        />
      </label>
      {!!audio.length && (
        <ol className="upload-file-list">
          {audio.map((f, i) => (
            <li key={f.name}>
              <span>{f.name}</span>
              <button
                type="button"
                aria-label={`Move ${f.name} earlier`}
                disabled={i === 0}
                onClick={() => {
                  const a = [...audio];
                  [a[i - 1], a[i]] = [a[i], a[i - 1]];
                  setAudio(a);
                  setTemplate(undefined);
                  change();
                }}
              >
                <ArrowUp />
              </button>
              <button
                type="button"
                aria-label={`Move ${f.name} later`}
                disabled={i === audio.length - 1}
                onClick={() => {
                  const a = [...audio];
                  [a[i], a[i + 1]] = [a[i + 1], a[i]];
                  setAudio(a);
                  setTemplate(undefined);
                  change();
                }}
              >
                <ArrowDown />
              </button>
            </li>
          ))}
        </ol>
      )}
      <label className="file-picker">
        <ImageSquare size={24} />
        <span>
          Cover image (optional)
          <small>{cover ? cover.name : "PNG, JPEG or WebP."}</small>
        </span>
        <input
          aria-label="Cover image"
          type="file"
          accept=".png,.jpg,.jpeg,.webp"
          onChange={(e) => {
            setCover(e.target.files?.[0] || null);
            change();
          }}
        />
      </label>
      <details>
        <summary>Use a prepared book description</summary>
        <p className="muted">
          Reuse pagechime-book.json to restore titles and track order. Select
          its matching files above.
        </p>
        <label className="file-picker">
          <FileText size={24} />
          <span>
            Book description
            <small>Choose a pagechime-book.json file.</small>
          </span>
          <input
            aria-label="Book description JSON"
            type="file"
            accept=".json,application/json"
            onChange={async (e) => {
              try {
                const f = e.target.files?.[0];
                if (f) {
                  if (f.size > 100000)
                    throw Error("Choose a smaller book description.");
                  applyTemplate(JSON.parse(await f.text()));
                }
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          />
        </label>
      </details>
    </fieldset>
  );
}
