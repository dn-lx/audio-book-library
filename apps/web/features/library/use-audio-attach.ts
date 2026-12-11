// When an audio job finishes, downloads it and adds it to its book.
import { useEffect } from "react";
import {
  type Book,
  validateBook,
  type NarrationJob,
  type BookEdition,
  addEdition,
  knowsEdition,
  editionLabel,
  ReaderAccount,
} from "@audio-book-library/core";
import { unpackZip } from "../../lib/zip";
import { api, attachFailed } from "../narration/job-status";
import type { RefObject, Dispatch, SetStateAction } from "react";
import type { StoredBook } from "../../lib/storage";

export function useAudioAttach({
  account,
  boot,
  jobsOwner,
  accountId,
  jobs,
  getLocalBooks,
  attaching,
  changeRecord,
  setJobError,
  notify,
  attachFailures,
  putLocalBook,
}: {
  account: ReaderAccount | null;
  boot: boolean;
  jobsOwner: RefObject<string | undefined>;
  accountId: RefObject<string | undefined>;
  jobs: NarrationJob[];
  getLocalBooks: () => Promise<StoredBook[]>;
  attaching: RefObject<Set<string>>;
  changeRecord: (
    bookId: string,
    change: (record: StoredBook) => StoredBook,
  ) => Promise<void>;
  setJobError: Dispatch<SetStateAction<string>>;
  notify: (text: string) => void;
  attachFailures: RefObject<Set<string>>;
  putLocalBook: (book: StoredBook) => Promise<IDBValidKey>;
}) {
  useEffect(() => {
    if (!account || boot || jobsOwner.current !== account.id) return;
    const owner = account.id;
    const cancelled = () => accountId.current !== owner;
    const newest = new Map<string, NarrationJob>();
    for (const job of jobs)
      if (
        !newest.has(job.bookId) ||
        newest.get(job.bookId)!.createdAt < job.createdAt
      )
        newest.set(job.bookId, job);
    /** A finished audio job arrives as a ZIP: download it, check it, and add it to the book as a new audio version. */
    async function attach(job: NarrationJob) {
      try {
        const record = (await getLocalBooks()).find(
          (r) => r.book.id === job.bookId,
        );
        if (!record || knowsEdition(record, job.id)) return;
        const { url } = await api.getNarrationBundle(job.id);
        const response = await fetch(url);
        if (!response.ok) throw Error("Bundle download failed.");
        const bundle = await unpackZip(await response.blob());
        const raw = bundle.bookJson as Book;
        if (!raw || !Array.isArray(raw.chapters) || !raw.chapters.length)
          throw Error("Invalid audio bundle.");
        const orderedAudio = raw.chapters.map((c) => {
          const name = c.file || c.audio,
            blob = bundle.files.get(name);
          if (!blob || !blob.size)
            throw Error("Audio file missing from bundle.");
          return { name, blob };
        });
        const book = validateBook({
          ...raw,
          id: record.book.id,
          pdf: "",
          cover: undefined,
        });
        if (record.pdf) {
          // Narration bundles use page 1. Restore the PDF locations of the original paragraphs.
          book.pageCount = record.book.pageCount;
          book.chapters = book.chapters.map((chapter, i) => {
            const original = record.book.chapters[i];
            const segments = chapter.segments.map((segment, j) => {
              const prior = original?.segments[j];
              return prior?.text === segment.text
                ? { ...segment, page: prior.page }
                : segment;
            });
            return {
              ...chapter,
              firstPage: segments[0]?.page ?? original?.firstPage ?? 1,
              segments,
            };
          });
        }
        if (cancelled()) {
          attaching.current.delete(job.id);
          return;
        }
        const engine = job.engine,
          engineUsed = job.engineUsed,
          voice = job.voicePreset ?? "";
        const edition: BookEdition = {
          id: job.id,
          engine,
          ...(engineUsed ? { engineUsed } : {}),
          voice,
          label: editionLabel(engineUsed ?? engine, voice),
          createdAt: job.createdAt,
          priceUsd: job.chargedUsd,
          book,
          audio: orderedAudio,
        };
        const cover = bundle.files.get("cover.webp");
        await changeRecord(job.bookId, (current) => {
          const added = addEdition(current, edition);
          return added === current || current.cover || !cover
            ? added
            : { ...added, cover };
        });
        if (cancelled()) return;
        setJobError((e) => (e === attachFailed ? "" : e));
        notify("Audio ready");
      } catch {
        if (cancelled()) {
          attaching.current.delete(job.id);
          return;
        }
        // Each job is tried once per session; only a book's newest job is worth reporting.
        if (newest.get(job.bookId)?.id === job.id) {
          attachFailures.current.add(job.id);
          setJobError(attachFailed);
        }
      }
    }
    // Newest first, so a book without audio starts with its latest recording.
    const pending = jobs
      .filter((j) => j.status === "ready" && !attaching.current.has(j.id))
      .sort((a, z) => z.createdAt.localeCompare(a.createdAt));
    pending.forEach((j) => attaching.current.add(j.id));
    void (async () => {
      for (const job of pending) await attach(job);
    })();
  }, [account?.id, jobs, boot, getLocalBooks, putLocalBook, notify]);
}
