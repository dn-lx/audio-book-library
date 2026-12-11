"use client";
/**
 * Shares "who is signed in, and their saved data" with every component.
 * account-gate.tsx fills it; components read it with useAccount().
 */
import { createContext, useContext } from "react";
import type { ReaderAccount } from "@audio-book-library/core";
import type { ReaderStorage } from "./storage";
export const AccountContext = createContext<{
  account: ReaderAccount | null;
  isGuest: boolean;
  requestAccount: () => void;
  storage: ReaderStorage;
  logout: () => Promise<void>;
  syncMessage: string;
  keepLocalChanges: () => Promise<void>;
  takeCloudChanges: () => Promise<void>;
  cloudVersion: number;
} | null>(null);
export function useAccount() {
  const value = useContext(AccountContext);
  if (!value) throw Error("Please sign in first.");
  return value;
}
