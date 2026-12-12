"use client";
/**
 * The step-by-step "Add book" dialog: take a GitHub link, text or PDF,
 * choose title, cover and voice, save the book on this device and optionally
 * ask the server for audio. Opened by reader-app.tsx.
 */

import { useEffect, useRef, useState } from "react";
import { Check } from "@phosphor-icons/react";
import {
  parseMarkdownToSource,
  ReaderApiError,
  sourceChars,
  sourceWords,
  validateBook,
  type Book,
  type NarrationCapacity,
  type NarrationJob,
  type NormalizedBookSource,
} from "@audio-book-library/core";
import { useAccount } from "../lib/account";
import { materialize, type StoredBook } from "../lib/storage";
import Modal from "./modal";
import {
  audioLimitNote,
  useVoiceChoice,
  withVoice,
  type VoiceRequest,
} from "./voice-picker";
import {
  GITHUB_HINT,
  githubParts,
  githubText,
  preparePdf,
} from "../features/import/book-source-readers";
import { SourceStep } from "../features/import/source-step";
import { DetailsStep } from "../features/import/details-step";
import { steps, sources, stages } from "../features/import/wizard-constants";
import { NarrationStep } from "../features/import/narration-step";
import { api } from "../features/import/import-api";
import { useNarrationJob } from "../features/import/use-narration-job";

export default function AddBookWizard({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (book: Book, generating?: boolean, stay?: boolean) => void;
}) {
  const {
    account,
    storage: { putLocalBook, getLocalBooks },
  } = useAccount();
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
  const choice = useVoiceChoice(
    step === 2 && canCreate,
    source ? sourceChars(source) : 0,
  );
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
      (r) => {
        if (!cancelled) setCapacity(r.capacity);
      },
      () => {
        if (!cancelled) setCapacity(undefined);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [step, canCreate, account?.id, source, slotsCheck]);
  useNarrationJob({
    savedId,
    step,
    setError,
    setJob,
    getLocalBooks,
    setRecord,
    setStep,
  });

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
        const contents =
          tab === "github"
            ? await githubText(github)
            : textFile
              ? await textFile.text()
              : text;
        src = parseMarkdownToSource(contents, { sourceType: tab });
        if (!src.chapters.length || src.chapters.some((c) => !c.text.trim()))
          throw Error("Add text for each chapter.");
        if (src.title === "Untitled") {
          const first = src.chapters[0].paragraphs[0]
            .trim()
            .replace(/\s+/g, " ");
          src = {
            ...src,
            title:
              first.length > 60
                ? first
                    .slice(0, 61)
                    .replace(/ [^ ]*$/, "")
                    .slice(0, 60)
                : first,
          };
        }
        const chapters = src.chapters.map((c) => ({
          title: c.title,
          audio: "",
          duration: 0,
          segments: c.paragraphs.map((p) => ({
            text: p,
            start: 0,
            end: 0,
            page: 1,
          })),
        }));
        next = {
          book: validateBook({
            id,
            title: src.title,
            author: src.author,
            pdf: "",
            pageCount: 1,
            duration: 0,
            chapters,
          }),
          audio: [],
        };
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
    const bookTitle = title.trim(),
      bookAuthor = author.trim();
    if (!record || !bookTitle) {
      setError("Enter a title.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const narrationSource = source
        ? withVoice(
            { ...source, title: bookTitle, author: bookAuthor },
            request?.voicePreset ?? choice.voice?.id ?? "stoic-calm",
          )
        : undefined;
      const updated = {
        ...record,
        narrationSource,
        cover: coverFile,
        book: {
          ...record.book,
          title: bookTitle,
          author: bookAuthor,
          coverTone,
        },
      };
      await putLocalBook(updated);
      setRecord(updated);
      if (request && narrationSource) {
        try {
          const result = await api.createNarrationJob({
            bookId: updated.book.id,
            source: narrationSource,
            ...request,
          });
          setJob(result.job);
        } catch (e) {
          setError(
            e instanceof ReaderApiError && e.code
              ? e.message
              : "Book saved. Could not start audio. Try again.",
          );
          setRefused(true);
          setSlotsCheck((n) => n + 1);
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
  const stage =
    job?.status === "ready"
      ? stages.length
      : stages.findIndex((s) => s.status === (job?.status ?? "queued"));
  function startReading() {
    if (record) onImported(materialize(record), false);
  }

  return (
    <Modal title="Add a book" onClose={busy ? () => {} : onClose} wide>
      <div className="import-form">
        <ol className="wizard-stepper" aria-label="Book creation progress">
          {steps.map((label, i) => (
            <li
              key={label}
              aria-current={step === i + 1 ? "step" : undefined}
              className={i + 1 < step ? "is-done" : undefined}
            >
              <span className="step-circle" aria-hidden="true">
                {i + 1 < step ? <Check size={14} weight="bold" /> : i + 1}
              </span>
              <span className="step-label">{label}</span>
            </li>
          ))}
        </ol>
        <h3 key={step} ref={heading} tabIndex={-1} className="wizard-heading">
          {steps[step - 1]}
        </h3>
        {step === 1 && (
          <SourceStep
            tab={tab}
            busy={busy}
            setRecord={setRecord}
            setTab={setTab}
            setError={setError}
            githubInput={githubInput}
            github={github}
            githubError={githubError}
            setGithub={setGithub}
            setGithubError={setGithubError}
            textFile={textFile}
            setTextFile={setTextFile}
            setText={setText}
            text={text}
            pdf={pdf}
            setPdf={setPdf}
            prepare={prepare}
          />
        )}
        {step === 2 && (
          <DetailsStep
            coverTone={coverTone}
            coverPreviewUrl={coverPreviewUrl}
            title={title}
            author={author}
            setTitle={setTitle}
            setAuthor={setAuthor}
            chapterCount={chapterCount}
            words={words}
            setCoverTone={setCoverTone}
            coverFile={coverFile}
            setCoverFile={setCoverFile}
            source={source}
            account={account}
            tooLong={tooLong}
            canCreate={canCreate}
            choice={choice}
            tab={tab}
            capacity={capacity}
            busy={busy}
            setError={setError}
            setStep={setStep}
            save={save}
            refused={refused}
          />
        )}
        {step === 3 && (
          <NarrationStep
            stage={stage}
            job={job}
            startReading={startReading}
            onClose={onClose}
          />
        )}
        {step === 4 && (
          <>
            <p>Your audiobook is ready to listen to.</p>
            <div className="wizard-actions">
              <button
                type="button"
                className="primary-button"
                onClick={startReading}
              >
                Start Listening
              </button>
            </div>
          </>
        )}
        {error && (
          <p className="error-box" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
