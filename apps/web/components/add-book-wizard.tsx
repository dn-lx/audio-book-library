"use client";
/**
 * The step-by-step "Add book" dialog: take a GitHub link, text or PDF,
 * choose title, cover and voice, save the book on this device and optionally
 * ask the server for audio. Opened by reader-app.tsx.
 */

import { useEffect, useRef, useState } from "react";
import { Check, FilePdf, FileText, ImageSquare, LinkSimple } from "@phosphor-icons/react";
import {
  AUDIO_WORD_LIMIT, narrationFailureMessage, parseMarkdownToSource, readerClient,
  ReaderApiError, sourceChars, sourceWords, validateBook, type Book,
  type NarrationCapacity, type NarrationJob, type NormalizedBookSource, type Segment,
} from "@audio-book-library/core";
import { useAccount } from "../lib/account";
import { pdfLibrary } from "../lib/pdf";
import { materialize, type StoredBook } from "../lib/storage";
import FileDropzone from "./file-dropzone";
import Modal from "./modal";
import VoicePicker, { audioLimitNote, useVoiceChoice, withVoice, type VoiceRequest } from "./voice-picker";

const api = readerClient("/api/reader");
const GITHUB_HINT = "Enter a GitHub repository address, like https://github.com/owner/repository.";
const steps = ["Source", "Title, Cover & Voice", "Creating Audio", "Ready"];
const sources = [
  { id: "github", label: "GitHub URL", hint: "Import Markdown from a repo", icon: LinkSimple },
  { id: "text", label: "Paste / Markdown", hint: "Paste text or upload .md / .txt", icon: FileText },
  { id: "pdf", label: "PDF", hint: "Upload a PDF to read or listen", icon: FilePdf },
] as const;
const coverColors = ["Coral", "Forest", "Marigold", "Cobalt", "Plum", "Slate"];
const stages = [
  { status: "prepared", label: "Text prepared" },
  { status: "queued", label: "In queue" },
  { status: "synthesizing", label: "Recording narration" },
  { status: "aligning", label: "Syncing text & audio" },
  { status: "packaging", label: "Finishing up" },
];
const BUSY_NOTICE = "All resources are currently in use. You can save and read now, and create audio later.";
const STATUS_ERROR = "Could not refresh audio status. Retrying…";

function githubParts(value: string) {
  let url: URL;
  try { url = new URL(value.trim()); } catch { return null; }
  const parts = url.pathname.split("/").filter(Boolean);
  return url.protocol === "https:" && url.hostname === "github.com" && parts.length >= 2 ? parts : null;
}

/** Fetches a Markdown or text file from GitHub; for a folder it looks for index.md or README.md. */
async function githubText(value: string) {
  const parts = githubParts(value);
  if (!parts) throw Error(GITHUB_HINT);
  const [owner, repo] = parts;
  const branch = parts[2] === "tree" || parts[2] === "blob" ? parts[3] : "";
  const path = parts.slice(branch ? 4 : 2).join("/");
  const candidates = /\.(md|txt)$/i.test(path)
    ? [path]
    : [path && `${path}/index.md`, path && `${path}/README.md`, "index.md", "README.md"].filter(Boolean);
  for (const candidate of candidates) {
    const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${candidate.split("/").map(encodeURIComponent).join("/")}`;
    const response = await fetch(branch ? `${url}?ref=${encodeURIComponent(branch)}` : url, {
      headers: { Accept: "application/vnd.github.raw+json" },
    });
    if (response.ok) return response.text();
  }
  throw Error("Could not find index.md or README.md in that repository.");
}

/** Pulls the text out of a PDF inside the browser. A large vertical gap is treated as a new paragraph. */
async function preparePdf(pdf: File, id: string) {
  const title = pdf.name.replace(/\.pdf$/i, "").replace(/[_-]/g, " ").trim() || "Untitled";
  const lib = await pdfLibrary();
  const loading = lib.getDocument({ data: new Uint8Array(await pdf.arrayBuffer()), isEvalSupported: false });
  const doc = await loading.promise.catch(async error => {
    await loading.destroy();
    throw error;
  });
  const segments: Segment[] = [];
  try {
    if (doc.numPages > 500) throw Error("Choose a PDF with 500 pages or fewer.");
    for (let page = 1; page <= doc.numPages; page++) {
      const { items } = await (await doc.getPage(page)).getTextContent();
      let paragraph: string[] = [];
      let lineY: number | undefined;
      let lineHeight = 0;
      function finishParagraph() {
        const text = paragraph.join(" ").replace(/\s+/g, " ").trim();
        if (text) segments.push({ text, start: 0, end: 0, page });
        paragraph = [];
      }
      for (const item of items) {
        if (!("str" in item)) continue;
        if (!item.str.trim()) {
          if (item.hasEOL) finishParagraph();
          continue;
        }
        const y = item.transform[5];
        if (lineY !== undefined && Math.abs(y - lineY) > 1.5 * Math.max(lineHeight, item.height))
          finishParagraph();
        paragraph.push(item.str);
        lineY = y;
        lineHeight = item.height;
      }
      finishParagraph();
    }

    const hasText = segments.some(s => /[\p{L}\p{N}]/u.test(s.text));
    const paragraphs = segments.map(s => s.text);
    const source: NormalizedBookSource | null = hasText ? {
      schemaVersion: 1, id, title, author: "", sourceType: "pdf",
      chapters: [{ id: "chapter-1", title, paragraphs, text: paragraphs.join("\n\n") }],
    } : null;
    const book = validateBook({
      // The saved blob is materialized into the reader URL when the book opens.
      id, title, author: "", pdf: pdf.name || "book.pdf", pageCount: doc.numPages, duration: 0,
      chapters: [{
        title, audio: "", duration: 0, firstPage: hasText ? segments[0].page : 1,
        segments: hasText ? segments : [],
      }],
    });
    return { record: { book, pdf, audio: [] }, source };
  } finally {
    await doc.destroy();
  }
}

export default function AddBookWizard({ onClose, onImported }: {
  onClose: () => void;
  onImported: (book: Book, generating?: boolean, stay?: boolean) => void;
}) {
  const { account, storage: { putLocalBook, getLocalBooks } } = useAccount();
  const [step, setStep] = useState(1);
  const [tab, setTab] = useState<(typeof sources)[number]["id"]>("github");
  const [text, setText] = useState("");
  const [github, setGithub] = useState("");
  const [textFile, setTextFile] = useState<File | null>(null);
  const [pdf, setPdf] = useState<File | null>(null);
  const [record, setRecord] = useState<StoredBook | null>(null);
  const [source, setSource] = useState<NormalizedBookSource | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [coverTone, setCoverTone] = useState(0);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState("");
  const [job, setJob] = useState<NarrationJob | null>(null);
  const [capacity, setCapacity] = useState<NarrationCapacity>();
  const [slotsCheck, setSlotsCheck] = useState(0);
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [githubError, setGithubError] = useState("");
  const githubInput = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const lastStep = useRef(step);
  const tooLong = source ? audioLimitNote(source) : null;
  const canCreate = !!source && !!account && !tooLong;
  const choice = useVoiceChoice(step === 2 && canCreate, source ? sourceChars(source) : 0);
  const savedId = record?.book.id;

  useEffect(() => {
    if (lastStep.current !== step) heading.current?.focus();
    lastStep.current = step;
  }, [step]);

  useEffect(() => {
    if (!coverFile) {
      setCoverPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(coverFile);
    setCoverPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);

  useEffect(() => {
    if (step !== 2 || !canCreate) return;
    let cancelled = false;
    api.listNarrationJobs().then(
      r => { if (!cancelled) setCapacity(r.capacity); },
      () => { if (!cancelled) setCapacity(undefined); },
    );
    return () => { cancelled = true; };
  }, [step, canCreate, account?.id, source, slotsCheck]);

  useEffect(() => {
    if (!savedId || step !== 3) return;
    let cancelled = false;
    async function poll() {
      try {
        const result = await api.listNarrationJobs();
        const current = result.jobs.filter(j => j.bookId === savedId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
        if (cancelled) return;
        setError(message => message === STATUS_ERROR ? "" : message);
        if (current) setJob(current);
        if (current?.status === "ready") {
          const saved = (await getLocalBooks()).find(r => r.book.id === savedId);
          if (!cancelled && saved?.audio.length) {
            setRecord(saved);
            setStep(4);
          }
        }
      } catch {
        if (!cancelled) setError(STATUS_ERROR);
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), 4000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [savedId, step, getLocalBooks]);

  /** Step 1 to 2: turn whatever was chosen into a book. */
  async function prepare() {
    setError("");
    if (record) {
      setStep(2);
      return;
    }
    if (tab === "github" && !githubParts(github)) {
      setGithubError(GITHUB_HINT);
      githubInput.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const id = "local-" + crypto.randomUUID();
      let next: StoredBook;
      let src: NormalizedBookSource | null;
      if (tab === "pdf") {
        if (!pdf) throw Error("Choose a PDF file.");
        ({ record: next, source: src } = await preparePdf(pdf, id));
      } else {
        const contents = tab === "github" ? await githubText(github) : textFile ? await textFile.text() : text;
        src = parseMarkdownToSource(contents, { sourceType: tab });
        if (!src.chapters.length || src.chapters.some(c => !c.text.trim())) throw Error("Add text for each chapter.");
        if (src.title === "Untitled") {
          const first = src.chapters[0].paragraphs[0].trim().replace(/\s+/g, " ");
          src = { ...src, title: first.length > 60 ? first.slice(0, 61).replace(/ [^ ]*$/, "").slice(0, 60) : first };
        }
        const chapters = src.chapters.map(c => ({
          title: c.title, audio: "", duration: 0,
          segments: c.paragraphs.map(p => ({ text: p, start: 0, end: 0, page: 1 })),
        }));
        next = { book: validateBook({ id, title: src.title, author: src.author, pdf: "", pageCount: 1, duration: 0, chapters }), audio: [] };
      }
      setRecord(next);
      setSource(src);
      setTitle(next.book.title);
      setAuthor(next.book.author);
      setCapacity(undefined);
      setRefused(false);
      setStep(2);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open this source.");
    } finally {
      setBusy(false);
    }
  }

  /** Saves the book first, so it is not lost if the audio request fails. */
  async function save(request?: VoiceRequest) {
    const bookTitle = title.trim(), bookAuthor = author.trim();
    if (!record || !bookTitle) { setError("Enter a title."); return; }
    setBusy(true);
    setError("");
    try {
      const narrationSource = source ? withVoice(
        { ...source, title: bookTitle, author: bookAuthor },
        request?.voicePreset ?? choice.voice?.id ?? "stoic-calm",
      ) : undefined;
      const updated = {
        ...record, narrationSource, cover: coverFile,
        book: { ...record.book, title: bookTitle, author: bookAuthor, coverTone },
      };
      await putLocalBook(updated);
      setRecord(updated);
      if (request && narrationSource) {
        try {
          const result = await api.createNarrationJob({ bookId: updated.book.id, source: narrationSource, ...request });
          setJob(result.job);
        } catch (e) {
          setError(e instanceof ReaderApiError && e.code ? e.message : "Book saved. Could not start audio. Try again.");
          setRefused(true);
          setSlotsCheck(n => n + 1);
          if (e instanceof ReaderApiError) void choice.reload();
          onImported(materialize(updated), true, true);
          return;
        }
        setRefused(false);
        setStep(3);
        onImported(materialize(updated), true, true);
      } else {
        onImported(materialize(updated), false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save your book.");
    } finally {
      setBusy(false);
    }
  }

  const words = source ? sourceWords(source) : 0;
  const chapterCount = record?.book.chapters.length ?? 0;
  const stage = job?.status === "ready" ? stages.length : stages.findIndex(s => s.status === (job?.status ?? "queued"));
  function startReading() {
    if (record) onImported(materialize(record), false);
  }

  return (
    <Modal title="Add a book" onClose={busy ? () => {} : onClose} wide>
      <div className="import-form">
        <ol className="wizard-stepper" aria-label="Book creation progress">
          {steps.map((label, i) => (
            <li key={label} aria-current={step === i + 1 ? "step" : undefined} className={i + 1 < step ? "is-done" : undefined}>
              <span className="step-circle" aria-hidden="true">{i + 1 < step ? <Check size={14} weight="bold" /> : i + 1}</span>
              <span className="step-label">{label}</span>
            </li>
          ))}
        </ol>
        <h3 key={step} ref={heading} tabIndex={-1} className="wizard-heading">{steps[step - 1]}</h3>
        {step === 1 && <>
          <div className="source-cards" role="group" aria-label="Source type">
            {sources.map(({ id, label, hint, icon: Icon }) => (
              <button key={id} type="button" aria-label={label} aria-describedby={`source-${id}-hint`} aria-pressed={tab === id} disabled={busy} onClick={() => {
                if (tab !== id) setRecord(null);
                setTab(id);
                setError("");
              }}>
                <Icon size={20} aria-hidden="true" />
                <strong>{label}</strong>
                <small id={`source-${id}-hint`}>{hint}</small>
              </button>
            ))}
          </div>
          {tab === "github" && <>
            <label>GitHub URL
              <input ref={githubInput} id="github-url" inputMode="url" value={github} aria-invalid={!!githubError}
                aria-describedby={githubError ? "github-error" : undefined}
                onChange={e => { setGithub(e.target.value); setRecord(null); setGithubError(""); }}
                onBlur={() => { if (github.trim() && !githubParts(github)) setGithubError(GITHUB_HINT); }}
                placeholder="https://github.com/owner/repository" />
            </label>
            {githubError && <p id="github-error" className="field-error" role="alert">{githubError}</p>}
          </>}
          {tab === "text" && <>
            <FileDropzone label="Upload text" hint="Choose a .md or .txt file, or drop it here" accept=".md,.txt,text/plain,text/markdown"
              file={textFile} onFile={file => { setTextFile(file); setRecord(null); if (file) setText(""); }} icon={<FileText size={24} />} />
            <label>Paste text<textarea rows={7} value={text} aria-describedby="markdown-hint"
              onChange={e => { setText(e.target.value); setTextFile(null); setRecord(null); }} /></label>
            <p id="markdown-hint" className="quiet-note">Use # for the book title and ## to start each chapter. Audio supports up to {AUDIO_WORD_LIMIT.toLocaleString("en-US")} words.</p>
          </>}
          {tab === "pdf" && (
            <FileDropzone label="Book PDF" hint="Choose a PDF file, or drop it here" accept=".pdf,application/pdf"
              file={pdf} onFile={file => { setPdf(file); setRecord(null); }} icon={<FilePdf size={24} />} />
          )}
          <div className="wizard-actions">
            <button type="button" className="primary-button" disabled={busy} onClick={() => void prepare()}>{busy ? "Opening…" : "Continue"}</button>
          </div>
        </>}
        {step === 2 && <>
          <div className="cover-studio">
            <div className="cover-preview">
              <div className="book-cover" data-tone={coverTone}>
                {coverPreviewUrl && <img className="cover-image" src={coverPreviewUrl} alt="" />}
                <div className="cover-spine" />
                <div className="cover-name">{title || "Untitled"}</div>
                <div className="cover-rule" />
                <span className="cover-edition">{author}</span>
              </div>
            </div>
            <div className="cover-fields">
              <label>Title<input value={title} onChange={e => setTitle(e.target.value)} /></label>
              <label>Author<input value={author} onChange={e => setAuthor(e.target.value)} /></label>
              <p className="wizard-summary">{chapterCount} {chapterCount === 1 ? "chapter" : "chapters"} · {words.toLocaleString()} words{words > 0 && ` · ~${Math.max(1, Math.round(words / 150))} min listen`}</p>
              <fieldset className="cover-swatches">
                <legend>Cover colour</legend>
                <div>{coverColors.map((color, i) => (
                  <label key={color} data-tone={i} title={color}>
                    <input type="radio" name="cover-tone" aria-label={color} checked={coverTone === i} onChange={() => setCoverTone(i)} />
                    {coverTone === i && <Check size={16} weight="bold" aria-hidden="true" />}
                  </label>
                ))}</div>
              </fieldset>
              <FileDropzone compact maxBytes={5 * 1024 * 1024} label="Cover image (optional)" hint="PNG, JPEG or WebP"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" file={coverFile} onFile={setCoverFile} icon={<ImageSquare size={20} />} />
            </div>
          </div>
          {source && account && tooLong && <p className="account-error" role="alert">{tooLong}</p>}
          {canCreate && <VoicePicker choice={choice} />}
          {!source && tab === "pdf" && <p className="quiet-note">This PDF has no selectable text — you can save and read the original PDF.</p>}
          {canCreate && capacity?.free === 0 && <p className="wizard-slots" role="status">{BUSY_NOTICE}</p>}
          <div className="wizard-actions">
            <button type="button" className="secondary-button" disabled={busy} onClick={() => { setError(""); setStep(1); }}>Back</button>
            {canCreate ? <>
              <button type="button" className="secondary-button" disabled={busy} onClick={() => void save()}>Read without audio</button>
              <button type="button" className="primary-button" disabled={busy || !choice.request}
                onClick={() => { if (choice.request) void save(choice.request); }}>{refused ? "Try again" : "Create Audiobook"}</button>
            </> : <button type="button" className="primary-button" disabled={busy} onClick={() => void save()}>Save &amp; read</button>}
          </div>
        </>}
        {step === 3 && <>
          <ol className="generation-stages">
            {stages.map(({ status, label }, i) => (
              <li key={status} aria-current={i === stage ? "step" : undefined}>
                {label}{(i === 0 || i < stage) && <Check size={14} weight="bold" aria-hidden="true" />}
              </li>
            ))}
          </ol>
          <progress aria-label="Audiobook progress" max="100" value={job?.progressPct ?? 0} />
          <p role="status">{job?.status === "failed" ? narrationFailureMessage(job.error) : job?.status === "ready" ? "Attaching audio…" : `${stages[stage]?.label ?? "Waiting for status"} · ${Math.round(job?.progressPct ?? 0)}%`}</p>
          <p className="quiet-note">Your audio will appear in the book when it’s ready.</p>
          <div className="wizard-actions">
            <button type="button" className="primary-button" onClick={startReading}>Start reading now</button>
            <button type="button" className="secondary-button" onClick={onClose}>Back to library</button>
          </div>
        </>}
        {step === 4 && <>
          <p>Your audiobook is ready to listen to.</p>
          <div className="wizard-actions"><button type="button" className="primary-button" onClick={startReading}>Start Listening</button></div>
        </>}
        {error && <p className="error-box" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
