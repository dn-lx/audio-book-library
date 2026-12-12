/**
 * Sign-in and sync for the phone app, like account-gate.tsx on the web.
 * It still uses the Supabase server, not Neon. The session token is kept in the
 * phone's secure storage. App.tsx reads it with useReaderAccount().
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Alert } from "react-native";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  readerClient,
  ReaderApiError,
  ReaderNetworkError,
  ReaderSync,
  type ReaderSession,
  type CloudItem,
} from "@audio-book-library/core";
import { lookColors } from "./look";
import { useLook } from "./theme";
import { makeStyles } from "./features/account/account-styles";
import {
  BASE,
  SESSION,
  PENDING_LOGOUT,
  revokePending,
  Scope,
  Context,
} from "./features/account/account-context";
import { createGuestMode } from "./features/account/guest-mode";
import { SignInScreen } from "./features/account/sign-in-screen";
export default function ReaderAccountGate({
  children,
}: {
  children: ReactNode;
}) {
  const [scope, setScope] = useState<Omit<Scope, "syncMessage"> | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [syncMessage, setSyncMessage] = useState("");
  const [username, setUsername] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState(""),
    [invite, setInvite] = useState(""),
    [activate, setActivate] = useState(false),
    [register, setRegister] = useState(false),
    [showPassword, setShowPassword] = useState(false);
  // Sign-in follows the device theme; the paper/night setting is per account.
  const { look } = useLook(),
    colors = lookColors(look, "paper"),
    styles = useMemo(() => makeStyles(lookColors(look, "paper"), look), [look]);
  const generation = useRef(0);
  const engine = useRef<ReaderSync | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Opens the app for a session and starts syncing bookmarks, notes and reading places. */
  async function enter(s: ReaderSession & { token: string }, offline = false) {
    const attempt = ++generation.current;
    engine.current?.close();
    const api = readerClient(BASE, () => s.token, s.account.id),
      // Retain the original account namespace for installed-app continuity.
      prefix = `leaf.account.${s.account.id}.`;
    const read = async <T,>(key: string, fallback: T): Promise<T> => {
      try {
        return (
          JSON.parse((await AsyncStorage.getItem(prefix + key)) || "null") ??
          fallback
        );
      } catch {
        return fallback;
      }
    };
    const raw = async (key: string, value: unknown) => {
      await AsyncStorage.setItem(prefix + key, JSON.stringify(value));
    };
    let writes = Promise.resolve();
    const sync = new ReaderSync(
      api,
      (p) => {
        const data = JSON.stringify(p);
        writes = writes
          .then(() => AsyncStorage.setItem(prefix + "outbox", data))
          .catch(() =>
            setSyncMessage(
              "Device storage is unavailable. Keep the app open to sync.",
            ),
          );
      },
      await read("outbox", {}),
      (message, status) => {
        setSyncMessage(message);
        if (status === 401 && attempt === generation.current)
          void signOut(s.token, attempt);
      },
    );
    engine.current = sync;
    const store = async (key: string, value: unknown) => {
      try {
        const previous = await read<unknown>(key, null);
        await raw(key, value);
        if (key === "marks" || key === "notes") {
          const kind = key === "marks" ? "bookmark." : "note.",
            old = (previous || []) as { id: string }[],
            next = value as { id: string }[];
          for (const item of next)
            if (
              JSON.stringify(item) !==
              JSON.stringify(old.find((x) => x.id === item.id))
            )
              sync.change(kind + item.id, item as Record<string, unknown>);
          for (const item of old)
            if (!next.some((x) => x.id === item.id))
              sync.change(kind + item.id, null);
        } else if (key === "progress") {
          for (const [id, item] of Object.entries(
            value as Record<string, object>,
          ))
            if (
              JSON.stringify(item) !==
              JSON.stringify((previous as Record<string, object> | null)?.[id])
            )
              sync.change("progress." + id, { ...item, bookId: id });
        } else return true;
        if (!timer.current)
          timer.current = setTimeout(() => {
            timer.current = null;
            void sync.flush().then(() => {
              if (!sync.error) setSyncMessage("");
            });
          }, 1500);
        return true;
      } catch {
        Alert.alert(
          "Storage is unavailable",
          "Your latest change could not be saved.",
        );
        return false;
      }
    };
    if (!offline)
      await sync.start(async (items: CloudItem[]) => {
        // This callback is awaited by ReaderSync before the reader mounts.
        for (const [kind, key] of [
          ["bookmark.", "marks"],
          ["note.", "notes"],
        ]) {
          const existing = await read<{ id: string }[]>(key, []),
            map = new Map(existing.map((x) => [x.id, x]));
          for (const row of items.filter((x) => x.key.startsWith(kind))) {
            const id = row.key.slice(kind.length);
            if (row.value) map.set(id, row.value as { id: string });
            else map.delete(id);
          }
          await raw(key, [...map.values()]);
        }
        const progress = await read<Record<string, unknown>>("progress", {});
        for (const row of items.filter((x) => x.key.startsWith("progress.")))
          if (row.value) progress[row.key.slice(9)] = row.value;
        await raw("progress", progress);
      });
    if (attempt !== generation.current) return;
    await SecureStore.setItemAsync(SESSION, JSON.stringify(s));
    if (attempt !== generation.current) return;
    setPassword("");
    setScope({
      session: s,
      isGuest: false,
      storageId: s.account.id,
      requestAccount: () => {},
      api,
      read,
      store,
      logout: async () => {
        await signOut(s.token, attempt);
      },
      keepLocalChanges: async () => {
        await sync.keepLocalChanges();
        setSyncMessage(sync.error);
      },
    });
    setLoading(false);
    if (offline)
      setSyncMessage("Offline · changes will sync when you reconnect.");
  }
  async function signOut(token: string, expected = generation.current) {
    if (expected !== generation.current) return;
    generation.current++;
    engine.current?.close();
    if (timer.current) clearTimeout(timer.current);
    setScope(null);
    setSyncMessage("");
    let retained = true;
    try {
      await SecureStore.setItemAsync(PENDING_LOGOUT, token);
    } catch {
      retained = false;
    }
    try {
      await SecureStore.deleteItemAsync(SESSION);
    } catch {
      retained = false;
    }
    try {
      await readerClient(BASE, () => token)("/logout", "POST", {});
      await SecureStore.deleteItemAsync(PENDING_LOGOUT);
    } catch (e) {
      if (e instanceof ReaderApiError && e.status === 401) {
        try {
          await SecureStore.deleteItemAsync(PENDING_LOGOUT);
        } catch {}
      } else if (!retained)
        setError(
          "Signed out here. Reconnect to finish revoking this session; secure device storage is unavailable.",
        );
    }
  }
  useEffect(() => {
    if (!scope?.session) return;
    const verify = async () => {
      try {
        await scope.api("/me");
      } catch (e) {
        if (e instanceof ReaderApiError && e.status === 401)
          await scope.logout();
      }
    };
    const expiry = setTimeout(
      () => {
        void scope.logout();
      },
      Math.max(0, Date.parse(scope.session!.expiresAt) - Date.now()),
    );
    const poll = setInterval(() => {
      void verify();
    }, 60000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void verify();
    });
    return () => {
      clearTimeout(expiry);
      clearInterval(poll);
      sub.remove();
    };
  }, [scope]);
  useEffect(() => {
    (async () => {
      let saved: (ReaderSession & { token: string }) | null = null;
      try {
        await revokePending();
        saved = JSON.parse((await SecureStore.getItemAsync(SESSION)) || "null");
        if (saved) {
          const verified = await readerClient(
            BASE,
            () => saved!.token,
          )<ReaderSession>("/me");
          await enter({ ...verified, token: saved.token });
        }
      } catch (e) {
        if (
          saved &&
          e instanceof ReaderNetworkError &&
          Date.parse(saved.expiresAt) > Date.now()
        ) {
          try {
            await enter(saved, true);
          } catch {}
        } else if (e instanceof ReaderApiError && e.status === 401)
          await SecureStore.deleteItemAsync(SESSION);
      } finally {
        setLoading(false);
      }
    })();
    const retry = setInterval(() => {
      void engine.current?.flush();
    }, 15000);
    return () => {
      clearInterval(retry);
      engine.current?.close();
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  const { enterGuest } = createGuestMode({
    generation,
    engine,
    setScope,
    setSyncMessage,
  });
  if (scope)
    return (
      <Context.Provider value={{ ...scope, syncMessage }}>
        {children}
      </Context.Provider>
    );
  return (
    <SignInScreen
      styles={styles}
      look={look}
      loading={loading}
      activate={activate}
      register={register}
      colors={colors}
      invite={invite}
      setInvite={setInvite}
      name={name}
      setName={setName}
      username={username}
      setUsername={setUsername}
      password={password}
      setPassword={setPassword}
      showPassword={showPassword}
      setShowPassword={setShowPassword}
      error={error}
      busy={busy}
      setError={setError}
      setBusy={setBusy}
      setActivate={setActivate}
      setRegister={setRegister}
      enter={enter}
      enterGuest={enterGuest}
    />
  );
}
