"use client";
import { useSyncExternalStore } from "react";

/** The visual theme. Separate from the paper/night reading setting and kept per device. */
export const looks = [
  { id: "shelf", name: "Open Shelf", detail: "Bright, bold covers", headline: ["Read it.", "Or hear it."], swatch: ["#ffffff", "#2743e0", "#ffb4a2"], chrome: "#ffffff" },
  { id: "room", name: "Reading Room", detail: "Warm paper and olive", headline: ["Pick up", "where you left off."], swatch: ["#f5f3ec", "#65704f", "#b46d48"], chrome: "#f5f3ec" },
  { id: "studio", name: "Night Studio", detail: "Dark and audio-first", headline: ["Your listening", "queue."], swatch: ["#101418", "#c6f26a", "#f2a65a"], chrome: "#101418" },
] as const;
export type LookId = (typeof looks)[number]["id"];

const key = "pagechime.look";
const defaultLook: LookId = "shelf";
const listeners = new Set<() => void>();
let current: LookId | null = null;

const known = (value: unknown): value is LookId => looks.some((l) => l.id === value);
function read(): LookId {
  if (current) return current;
  try {
    const saved = localStorage.getItem(key);
    current = known(saved) ? saved : defaultLook;
  } catch {
    current = defaultLook;
  }
  return current;
}
export function applyLook(id: LookId = read()) {
  document.documentElement.dataset.look = id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", looks.find((l) => l.id === id)!.chrome);
}
export function setLook(id: LookId) {
  current = id;
  try {
    localStorage.setItem(key, id);
  } catch {
    // Storage can be unavailable; the choice then lasts for this visit.
  }
  applyLook(id);
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const useLook = () => useSyncExternalStore(subscribe, read, () => defaultLook);
