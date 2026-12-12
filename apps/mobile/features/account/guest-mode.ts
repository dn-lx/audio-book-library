// Browsing without an account: reading is kept in memory only and nothing is synced.
import {
  readerClient,
  ReaderApiError,
  ReaderSync,
} from "@audio-book-library/core";
import { Scope } from "./account-context";
import type { RefObject, Dispatch, SetStateAction } from "react";

export function createGuestMode({
  generation,
  engine,
  setScope,
  setSyncMessage,
}: {
  generation: RefObject<number>;
  engine: RefObject<ReaderSync | null>;
  setScope: Dispatch<SetStateAction<Omit<Scope, "syncMessage"> | null>>;
  setSyncMessage: Dispatch<SetStateAction<string>>;
}) {
  function enterGuest() {
    generation.current++;
    engine.current?.close();
    const values = new Map<string, unknown>(),
      storageId = "guest-" + Date.now();
    const leave = async () => {
      setScope(null);
    };
    setSyncMessage("");
    setScope({
      session: null,
      isGuest: true,
      storageId,
      requestAccount: () => void leave(),
      api: Object.assign(
        async () => {
          throw new ReaderApiError("Sign in to save your reading.", 401);
        },
        {
          listNarrationEngines: async () => {
            throw new ReaderApiError("Sign in to save your reading.", 401);
          },
          grantCredit: async () => {
            throw new ReaderApiError("Sign in to save your reading.", 401);
          },
          createNarrationJob: async () => {
            throw new ReaderApiError("Sign in to save your reading.", 401);
          },
          listNarrationJobs: async () => {
            throw new ReaderApiError("Sign in to save your reading.", 401);
          },
          getNarrationBundle: async () => {
            throw new ReaderApiError("Sign in to save your reading.", 401);
          },
          authConfig: async () => {
            throw new ReaderApiError("Sign in to save your reading.", 401);
          },
          supabaseLogin: async () => {
            throw new ReaderApiError("Sign in to save your reading.", 401);
          },
        },
      ) as ReturnType<typeof readerClient>,
      read: async <T>(key: string, fallback: T) =>
        (values.get(key) as T) ?? fallback,
      store: async (key, value) => {
        if (["marks", "notes", "outbox", "books"].includes(key)) return false;
        values.set(key, value);
        return true;
      },
      logout: leave,
      keepLocalChanges: async () => {},
    });
  }

  return {
    enterGuest,
  };
}
