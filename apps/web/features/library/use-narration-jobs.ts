// Audio jobs of the signed-in reader, refreshed every few seconds while one is running.
import { useEffect, useRef, useState } from "react";
import {
  type NarrationCapacity,
  type NarrationJob,
  type NormalizedBookSource,
  ReaderAccount,
} from "@audio-book-library/core";
import { type StoredBook } from "../../lib/storage";
import { type VoicePick } from "../../components/voice-picker";
import { api, progressUnavailable, activeJob } from "../narration/job-status";

export function useNarrationJobs({
  account,
}: {
  account: ReaderAccount | null;
}) {
  const [jobs, setJobs] = useState<NarrationJob[]>([]);
  const [jobRefresh, setJobRefresh] = useState(0);
  const [versions, setVersions] = useState<Record<string, StoredBook>>({});
  const [audioDialog, setAudioDialog] = useState<{
    bookId: string;
    title: string;
    source: NormalizedBookSource;
    initial?: VoicePick;
  } | null>(null);
  const [jobError, setJobError] = useState("");
  const [capacity, setCapacity] = useState<NarrationCapacity | undefined>(
    undefined,
  );
  const [refusedBooks, setRefusedBooks] = useState<string[]>([]);
  const attaching = useRef(new Set<string>());
  const attachFailures = useRef(new Set<string>());
  const recordQueue = useRef<Promise<unknown>>(Promise.resolve());
  const jobsOwner = useRef<string | undefined>(undefined);
  const accountId = useRef(account?.id);
  accountId.current = account?.id;
  useEffect(() => {
    if (!account) {
      setJobs([]);
      setCapacity(undefined);
      setRefusedBooks([]);
      setJobError("");
      return;
    }
    let cancelled = false,
      timer: ReturnType<typeof setTimeout> | undefined;
    async function poll() {
      try {
        const result = await api.listNarrationJobs();
        if (cancelled) return;
        jobsOwner.current = account?.id;
        setJobs(result.jobs);
        setCapacity(result.capacity);
        // Only clear this poll's own error; keep messages from refused attempts.
        setJobError((e) => (e === progressUnavailable ? "" : e));
        if (result.jobs.some(activeJob)) timer = setTimeout(poll, 5000);
      } catch {
        if (!cancelled) {
          setJobError((e) => e || progressUnavailable);
          timer = setTimeout(poll, 5000);
        }
      }
    }
    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [account?.id, jobRefresh]);

  return {
    setVersions,
    recordQueue,
    accountId,
    jobsOwner,
    jobs,
    attaching,
    setJobError,
    attachFailures,
    setAudioDialog,
    setJobs,
    setRefusedBooks,
    setJobRefresh,
    versions,
    refusedBooks,
    jobError,
    audioDialog,
    capacity,
  };
}
