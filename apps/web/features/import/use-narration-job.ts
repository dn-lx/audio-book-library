// Follows the narration job until the audio is ready.
import { useEffect } from "react";
import { type NarrationJob } from "@audio-book-library/core";
import { type StoredBook } from "../../lib/storage";
import { STATUS_ERROR } from "./wizard-constants";
import { api } from "./import-api";
import type { Dispatch, SetStateAction } from "react";

export function useNarrationJob({
  savedId,
  step,
  setError,
  setJob,
  getLocalBooks,
  setRecord,
  setStep,
}: {
  savedId: string | undefined;
  step: number;
  setError: Dispatch<SetStateAction<string>>;
  setJob: Dispatch<SetStateAction<NarrationJob | null>>;
  getLocalBooks: () => Promise<StoredBook[]>;
  setRecord: Dispatch<SetStateAction<StoredBook | null>>;
  setStep: Dispatch<SetStateAction<number>>;
}) {
  useEffect(() => {
    if (!savedId || step !== 3) return;
    let cancelled = false;
    async function poll() {
      try {
        const result = await api.listNarrationJobs();
        const current = result.jobs
          .filter((j) => j.bookId === savedId)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
        if (cancelled) return;
        setError((message) => (message === STATUS_ERROR ? "" : message));
        if (current) setJob(current);
        if (current?.status === "ready") {
          const saved = (await getLocalBooks()).find(
            (r) => r.book.id === savedId,
          );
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
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [savedId, step, getLocalBooks]);
}
