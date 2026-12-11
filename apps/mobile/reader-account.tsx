/**
 * Sign-in and sync for the phone app, like account-gate.tsx on the web.
 * It still uses the Supabase server, not Neon. The session token is kept in the
 * phone's secure storage. App.tsx reads it with useReaderAccount().
 */
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  AppState,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  readerClient,
  readerDetailsError,
  ReaderApiError,
  ReaderNetworkError,
  ReaderSync,
  type ReaderSession,
  type CloudItem,
} from "@audio-book-library/core";
import { StatusBar } from "expo-status-bar";
import { isDark, lookColors, type Colors, type LookId } from "./look";
import { lookType, useLook } from "./theme";
const BASE =
  "https://wbqnctrvxohxwiaignhg.supabase.co/functions/v1/book-reader-api";
const SESSION = "reader.session.v1";
const PENDING_LOGOUT = "reader.pending-logout.v1";
/** Finishes a sign-out that happened while offline. */
async function revokePending() {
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
type Scope = {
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
const Context = createContext<Scope | null>(null);
export function useReaderAccount() {
  const value = useContext(Context);
  if (!value) throw Error("Please sign in.");
  return value;
}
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
      read: async <T,>(key: string, fallback: T) =>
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
  if (scope)
    return (
      <Context.Provider value={{ ...scope, syncMessage }}>
        {children}
      </Context.Provider>
    );
  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style={isDark(look, "paper") ? "light" : "dark"} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        <View style={styles.emblem}>
          <Text style={styles.leaf}>❧</Text>
        </View>
        <Text style={styles.wordmark}>Pagechime.</Text>
        <Text style={styles.eyebrow}>YOUR READING SPACE</Text>
        <Text style={styles.title}>
          {loading
            ? "Settling you in…"
            : activate || register
              ? "Make yourself at home."
              : "Welcome back."}
        </Text>
        <Text style={styles.intro}>
          A little time for yourself. Your books and thoughts, in a place of
          their own.
        </Text>
        {loading ? (
          <ActivityIndicator color={colors.accent} />
        ) : (
          <>
            {activate && (
              <>
                <Text style={styles.label}>Private invitation</Text>
                <TextInput
                  style={styles.input}
                  value={invite}
                  onChangeText={setInvite}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </>
            )}
            {(activate || register) && (
              <>
                <Text style={styles.label}>Your name</Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  autoComplete="name"
                  maxLength={80}
                />
              </>
            )}
            <Text style={styles.label}>Username or email</Text>
            <TextInput
              accessibilityLabel="Username or email"
              style={styles.input}
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              maxLength={254}
            />
            <Text style={styles.label}>Password</Text>
            <TextInput
              accessibilityLabel="Password"
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoComplete={
                activate || register ? "new-password" : "current-password"
              }
              maxLength={256}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                showPassword ? "Hide password" : "Show password"
              }
              accessibilityState={{ selected: showPassword }}
              onPress={() => setShowPassword((v) => !v)}
            >
              <Text style={styles.link}>
                {showPassword ? "Hide password" : "Show password"}
              </Text>
            </Pressable>
            <Text style={styles.hint}>
              Use at least 12 characters. An email is used only to sign in;
              email recovery is not available yet.
            </Text>
            {!!error && (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              style={styles.primary}
              onPress={async () => {
                setError("");
                const invalid = readerDetailsError(
                  username,
                  password,
                  activate || register ? name : undefined,
                );
                if (invalid) {
                  setError(invalid);
                  return;
                }
                setBusy(true);
                try {
                  await revokePending();
                  let code = invite.trim();
                  if (code.includes("#invite="))
                    code = code.split("#invite=")[1];
                  const creating = activate || register;
                  const received = await readerClient(BASE)<
                    ReaderSession & { token: string }
                  >(
                    activate ? "/activate" : register ? "/register" : "/login",
                    "POST",
                    { username, password, displayName: name, invite: code },
                  );
                  if (creating) {
                    setActivate(false);
                    setRegister(false);
                    setInvite("");
                  }
                  try {
                    await enter(received);
                  } catch (error) {
                    if (creating)
                      throw Error(
                        "Your account was created, but the reader could not open. Sign in to try again.",
                      );
                    throw error;
                  }
                  setInvite("");
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Text style={styles.primaryText}>
                {busy
                  ? "A moment…"
                  : activate || register
                    ? "Create my account"
                    : "Enter my library →"}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => {
                setRegister(!register);
                setActivate(false);
                setError("");
              }}
            >
              <Text style={styles.link}>
                {register
                  ? "Already have an account? Sign in"
                  : "New here? Create an account"}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => {
                setActivate(!activate);
                setRegister(false);
                setError("");
              }}
            >
              <Text style={styles.link}>
                {activate ? "I already have an account" : "Have an invitation?"}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={enterGuest}
            >
              <Text style={styles.link}>Continue as guest →</Text>
            </Pressable>
            <Text style={styles.hint}>
              Guests can read and listen. An account saves bookmarks, notes and
              reading progress. Importing your own books requires an account.
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
function makeStyles(c: Colors, look: LookId) {
  const f = lookType[look],
    room = look === "room",
    radius = room ? 10 : 12;
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    content: {
      flexGrow: 1,
      justifyContent: "center",
      padding: 30,
      maxWidth: 500,
      width: "100%",
      alignSelf: "center",
    },
    emblem: {
      width: 70,
      height: 70,
      borderRadius: 35,
      backgroundColor: c.soft,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 20,
    },
    wordmark: {
      ...f.display,
      fontSize: 30,
      color: c.ink,
      marginBottom: 30,
    },
    leaf: { fontSize: 48, color: c.accent },
    eyebrow: {
      fontSize: 10,
      ...f.body,
      letterSpacing: 2,
      color: c.muted,
      marginBottom: 15,
    },
    title: {
      ...f.display,
      fontSize: 43,
      color: c.ink,
      letterSpacing: -1.4,
      marginBottom: 16,
    },
    intro: {
      ...f.body,
      fontSize: 15,
      lineHeight: 24,
      color: c.muted,
      marginBottom: 30,
    },
    label: {
      ...f.body,
      fontSize: 13,
      color: c.ink,
      marginBottom: 9,
      marginTop: 15,
    },
    input: {
      ...f.body,
      backgroundColor: c.paper,
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: radius,
      padding: 15,
      fontSize: 16,
      color: c.ink,
    },
    hint: {
      ...f.body,
      fontSize: 12,
      lineHeight: 19,
      color: c.muted,
      marginTop: 15,
    },
    error: { ...f.body, fontSize: 13, color: c.error, paddingVertical: 12 },
    primary: {
      backgroundColor: c.accent,
      padding: 18,
      borderRadius: radius,
      marginTop: 24,
      alignItems: "center",
    },
    primaryText: { ...(room ? {} : f.bold), color: c.onAccent, fontSize: 15 },
    link: {
      ...f.body,
      color: c.accent,
      textAlign: "center",
      padding: 20,
      fontSize: 13,
    },
  });
}
