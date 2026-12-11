"use client";
import { useState } from "react";
import { syncConflictMessage } from "@audio-book-library/core";
import { useAccount } from "../lib/account";

/** The two ways out of a note or bookmark that changed on two devices. */
export default function SyncChoice({ className = "sync-choice" }: { className?: string }) {
  const { syncMessage, keepLocalChanges, takeCloudChanges } = useAccount(),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState("");
  if (syncMessage !== syncConflictMessage) return null;
  async function choose(action: () => Promise<void>) {
    setBusy(true);
    setFailed("");
    try {
      await action();
    } catch (e) {
      setFailed((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={className}>
      <p role="status">{syncMessage}</p>
      <button disabled={busy} onClick={() => void choose(keepLocalChanges)}>
        Keep this device’s
      </button>
      <button disabled={busy} onClick={() => void choose(takeCloudChanges)}>
        Use the other device’s
      </button>
      {failed && <p className="account-error" role="alert">{failed}</p>}
    </div>
  );
}
