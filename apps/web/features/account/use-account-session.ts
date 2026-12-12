// Everything about being signed in: opening a session, restoring it on start, keeping it valid, signing out and guest mode.
import { useEffect, useState, useRef } from "react";
import {
  readerClient,
  ReaderSync,
  ReaderApiError,
  type ReaderSession,
  type CloudItem,
} from "@audio-book-library/core";
import {
  createGuestStorage,
  createReaderStorage,
  type ReaderStorage,
} from "../../lib/storage";
import { completeOAuthCallback } from "../../lib/supabase-auth";
import { workerScope } from "./worker-scope";
import { markGuest, wasGuest } from "./guest-tab";
import { api, remembered } from "./account-api";

export function useAccountSession() {
  const [session, setSession] = useState<ReaderSession | null>(null),
    [storage, setStorage] = useState<ReaderStorage | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [syncMessage, setSyncMessage] = useState(""),
    // Bumped when another device's notes or bookmarks replace the ones on screen.
    [cloudVersion, setCloudVersion] = useState(0),
    [invite, setInvite] = useState(""),
    [busy, setBusy] = useState(false),
    [guest, setGuest] = useState(false),
    [register, setRegister] = useState(false),
    [showPassword, setShowPassword] = useState(false),
    [authEnabled, setAuthEnabled] = useState(false),
    [legacy, setLegacy] = useState(false),
    [notice, setNotice] = useState("");
  const activeId = useRef<string | null>(null),
    generation = useRef(0);
  const engine = useRef<ReaderSync | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function clearSyncTimer() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }
  /** Opens the app for a session: sets up that account's storage and connects it to cloud sync. */
  async function enter(s: ReaderSession, offline = false) {
    const attempt = ++generation.current;
    markGuest(false);
    setGuest(false);
    activeId.current = s.account.id;
    engine.current?.close();
    clearSyncTimer();
    const scopedApi = readerClient("/api/reader", () => null, s.account.id);
    let store: ReaderStorage;
    const sync = new ReaderSync(
      scopedApi,
      (p) => store.writeSaved("outbox", p, true),
      createReaderStorage(s.account.id).readSaved("outbox", {}),
      (message, status) => {
        setSyncMessage(message);
        if (status === 401 && attempt === generation.current)
          void logout(attempt);
      },
    );
    store = createReaderStorage(s.account.id, (key, value, previous) => {
      if (key === "bookmarks" || key === "notes") {
        const prefix = key === "bookmarks" ? "bookmark." : "note.",
          next = value as { id: string }[],
          old = (previous || []) as { id: string }[];
        for (const item of next)
          if (
            JSON.stringify(item) !==
            JSON.stringify(old.find((x) => x.id === item.id))
          )
            sync.change(prefix + item.id, item as Record<string, unknown>);
        for (const item of old)
          if (!next.some((x) => x.id === item.id))
            sync.change(prefix + item.id, null);
      } else if (key.startsWith("progress."))
        sync.change(key, { ...(value as object), bookId: key.slice(9) });
      else return;
      if (!timer.current)
        timer.current = setTimeout(() => {
          timer.current = null;
          void sync.flush().then(() => {
            if (!sync.error) setSyncMessage("");
          });
        }, 1500);
    });
    engine.current = sync;
    const applyCloud = (items: CloudItem[]) => {
      for (const [kind, local] of [
        ["bookmark.", "bookmarks"],
        ["note.", "notes"],
      ]) {
        const existing = store.readSaved<{ id: string }[]>(local, []),
          map = new Map(existing.map((x) => [x.id, x]));
        for (const row of items.filter((x) => x.key.startsWith(kind))) {
          const id = row.key.slice(kind.length);
          if (row.value) map.set(id, row.value as { id: string });
          else map.delete(id);
        }
        store.writeSaved(local, [...map.values()], true);
      }
      for (const row of items.filter((x) => x.key.startsWith("progress.")))
        if (row.value) store.writeSaved(row.key, row.value, true);
      setCloudVersion((v) => v + 1);
    };
    sync.watch(applyCloud);
    if (!offline) await sync.start(applyCloud);
    if (attempt !== generation.current) return;
    await workerScope(
      s.account.id,
      s.expiresAt,
      () => attempt === generation.current,
    );
    if (attempt !== generation.current) return;
    noSession.current = false;
    localStorage.setItem(remembered, JSON.stringify(s));
    localStorage.removeItem("leaf.reader.logged-out");
    activeId.current = s.account.id;
    setStorage(store);
    setSession(s);
    setLoading(false);
    if (offline)
      setSyncMessage("Offline · your changes will sync when you reconnect.");
  }
  useEffect(() => {
    const fragment = new URLSearchParams(location.hash.slice(1)),
      code = fragment.get("invite");
    if (code) {
      setInvite(code);
      history.replaceState(null, "", location.pathname);
    }
    const initial = generation.current;
    (async () => {
      try {
        void api
          .authConfig()
          .then((c) => setAuthEnabled(!!c?.googleEnabled))
          .catch(() => {});
        const callback = await completeOAuthCallback();
        if (callback) {
          await enter(callback);
          return;
        }
        if (localStorage.getItem("leaf.reader.logged-out")) {
          await revoke();
        }
        const restored = await api<ReaderSession>("/me");
        if (initial !== generation.current) return;
        await enter(restored);
      } catch (e) {
        if (initial !== generation.current) return;
        let saved: ReaderSession | null = null;
        try {
          saved = JSON.parse(localStorage.getItem(remembered) || "null");
        } catch {}
        if (
          !navigator.onLine &&
          saved &&
          Date.parse(saved.expiresAt) > Date.now() &&
          !localStorage.getItem("leaf.reader.logged-out")
        ) {
          try {
            await enter(saved, true);
            return;
          } catch {}
        }
        if (e instanceof ReaderApiError && e.status === 401) {
          noSession.current = true;
          const hadRemembered = !!localStorage.getItem(remembered);
          localStorage.removeItem(remembered);
          if (hadRemembered) await workerScope(null).catch(() => {});
          else void workerScope(null).catch(() => {});
          if (!code && wasGuest()) {
            await enterGuest();
            return;
          }
        }
        if (!(e instanceof ReaderApiError && e.status === 401))
          setError(e instanceof Error ? e.message : "Please try again.");
        setLoading(false);
      }
    })();
    const online = () => {
      if (engine.current)
        engine.current
          .flush()
          .then(() => setSyncMessage(engine.current?.error || ""));
    };
    window.addEventListener("online", online);
    const retry = setInterval(online, 15000);
    const changed = (e: StorageEvent) => {
      if (e.key !== remembered) return;
      noSession.current = false;
      let next = null;
      try {
        next = JSON.parse(e.newValue || "null")?.account?.id;
      } catch {}
      if (next !== activeId.current) {
        generation.current++;
        engine.current?.close();
        clearSyncTimer();
        activeId.current = null;
        markGuest(false);
        setSession(null);
        setGuest(false);
        setStorage(null);
        void workerScope(null);
        setError("Your account changed in another tab. Please sign in again.");
      }
    };
    window.addEventListener("storage", changed);
    return () => {
      engine.current?.close();
      clearSyncTimer();
      window.removeEventListener("online", online);
      clearInterval(retry);
      window.removeEventListener("storage", changed);
    };
  }, []);
  useEffect(() => {
    if (!session) return;
    const attempt = generation.current;
    const verify = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const s = await api<ReaderSession>("/me");
        if (attempt !== generation.current) return;
        if (s.account.id !== session.account.id) {
          engine.current?.close();
          clearSyncTimer();
          activeId.current = null;
          setSession(null);
          setStorage(null);
          await workerScope(null);
        }
      } catch (e) {
        if (
          e instanceof ReaderApiError &&
          e.status === 401 &&
          attempt === generation.current
        )
          await logout(attempt);
      }
    };
    const expiry = setTimeout(
      () => {
        void logout(attempt);
      },
      Math.max(0, Date.parse(session.expiresAt) - Date.now()),
    );
    const poll = setInterval(() => {
      void verify();
    }, 60000);
    window.addEventListener("focus", verify);
    document.addEventListener("visibilitychange", verify);
    return () => {
      clearTimeout(expiry);
      clearInterval(poll);
      window.removeEventListener("focus", verify);
      document.removeEventListener("visibilitychange", verify);
    };
  }, [session]);
  // Bumped when the reader switches forms, so typed credentials do not carry over.
  const [formVersion, setFormVersion] = useState(0);
  // True once the server has confirmed there is no session to revoke.
  const noSession = useRef(false);
  /** Ends the session on the server. A 401 means it is already gone, which counts as success. */
  async function revoke() {
    try {
      await api("/logout", "POST", {});
      localStorage.removeItem("leaf.reader.logged-out");
    } catch (e) {
      if (e instanceof ReaderApiError && e.status === 401)
        localStorage.removeItem("leaf.reader.logged-out");
      else throw e;
    }
    noSession.current = true;
  }
  /** `generation` counts sign-ins and sign-outs, so a slow request from an earlier one cannot act on the current one. */
  async function logout(expected = generation.current) {
    if (expected !== generation.current) return;
    generation.current++;
    setBusy(true);
    engine.current?.close();
    clearSyncTimer();
    // Unmount the reader before clearing the worker so playback and object URLs stop.
    activeId.current = null;
    markGuest(false);
    setSession(null);
    setGuest(false);
    setStorage(null);
    try {
      localStorage.removeItem(remembered);
    } catch {}
    try {
      localStorage.setItem("leaf.reader.logged-out", "1");
    } catch {
      setError(
        "Signed out here. Please reconnect to finish revoking this session.",
      );
    }
    await workerScope(null).catch(() => {});
    try {
      await revoke();
    } catch {}
    setSyncMessage("");
    setBusy(false);
  }
  function requestAccount() {
    generation.current++;
    markGuest(false);
    setGuest(false);
    setStorage(null);
    setError("");
    setRegister(false);
    setLoading(false);
  }
  /** Guest mode: sign out first, then use storage that lives in memory only. */
  async function enterGuest() {
    const attempt = ++generation.current;
    setBusy(true);
    engine.current?.close();
    clearSyncTimer();
    const signedOut = noSession.current;
    try {
      localStorage.removeItem(remembered);
      if (!signedOut) localStorage.setItem("leaf.reader.logged-out", "1");
    } catch {}
    activeId.current = null;
    setSession(null);
    setError("");
    setSyncMessage("");
    try {
      if (!signedOut) await revoke();
      await workerScope(null, undefined, () => attempt === generation.current);
      if (attempt !== generation.current) return;
      markGuest(true);
      setStorage(createGuestStorage());
      setGuest(true);
    } catch {
      if (attempt === generation.current)
        setError(
          "Guest reading could not open because sign-out cleanup did not finish. Check your connection and try again.",
        );
    } finally {
      if (attempt === generation.current) {
        setLoading(false);
        setBusy(false);
      }
    }
  }

  return {
    session,
    guest,
    storage,
    requestAccount,
    logout,
    syncMessage,
    cloudVersion,
    engine,
    setSyncMessage,
    loading,
    invite,
    register,
    formVersion,
    setError,
    authEnabled,
    legacy,
    setBusy,
    revoke,
    setNotice,
    enter,
    setInvite,
    setRegister,
    showPassword,
    setShowPassword,
    notice,
    error,
    busy,
    setLegacy,
    setFormVersion,
    enterGuest,
  };
}
