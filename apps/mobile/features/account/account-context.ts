// Phone sign-in: shared settings, the account context and the hook the app reads it with.
import { createContext, useContext } from "react";
import * as SecureStore from "expo-secure-store";
import {
  readerClient,
  ReaderApiError,
  type ReaderSession,
} from "@audio-book-library/core";

export const BASE =
  "https://wbqnctrvxohxwiaignhg.supabase.co/functions/v1/book-reader-api";

export const SESSION = "reader.session.v1";

export const PENDING_LOGOUT = "reader.pending-logout.v1";

/** Finishes a sign-out that happened while offline. */
export async function revokePending() {
  const token = await SecureStore.getItemAsync(PENDING_LOGOUT);
  if (!token) return;
  try {
    await readerClient(BASE, () => token)("/logout", "POST", {});
    await SecureStore.deleteItemAsync(PENDING_LOGOUT);
  } catch (e) {
    if (e instanceof ReaderApiError && e.status === 401)
      await SecureStore.deleteItemAsync(PENDING_LOGOUT);
    else throw e;
  }
}

export type Scope = {
  session: ReaderSession | null;
  isGuest: boolean;
  storageId: string;
  requestAccount: () => void;
  api: ReturnType<typeof readerClient>;
  read: <T>(key: string, fallback: T) => Promise<T>;
  store: (key: string, value: unknown) => Promise<boolean>;
  logout: () => Promise<void>;
  syncMessage: string;
  keepLocalChanges: () => Promise<void>;
};

export const Context = createContext<Scope | null>(null);

export function useReaderAccount() {
  const value = useContext(Context);
  if (!value) throw Error("Please sign in.");
  return value;
}
