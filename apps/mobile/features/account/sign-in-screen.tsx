// The sign-in, invitation and guest screen shown before the app opens.
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  readerClient,
  readerDetailsError,
  type ReaderSession,
} from "@audio-book-library/core";
import { StatusBar } from "expo-status-bar";
import { isDark } from "../../look";
import { BASE, revokePending } from "./account-context";
import type { AccountStyles } from "./account-styles";
import type { Colors } from "../../look";
import type { Dispatch, SetStateAction } from "react";

export function SignInScreen({
  styles,
  look,
  loading,
  activate,
  register,
  colors,
  invite,
  setInvite,
  name,
  setName,
  username,
  setUsername,
  password,
  setPassword,
  showPassword,
  setShowPassword,
  error,
  busy,
  setError,
  setBusy,
  setActivate,
  setRegister,
  enter,
  enterGuest,
}: {
  styles: AccountStyles;
  look: "shelf" | "room" | "studio";
  loading: boolean;
  activate: boolean;
  register: boolean;
  colors: Colors;
  invite: string;
  setInvite: Dispatch<SetStateAction<string>>;
  name: string;
  setName: Dispatch<SetStateAction<string>>;
  username: string;
  setUsername: Dispatch<SetStateAction<string>>;
  password: string;
  setPassword: Dispatch<SetStateAction<string>>;
  showPassword: boolean;
  setShowPassword: Dispatch<SetStateAction<boolean>>;
  error: string;
  busy: boolean;
  setError: Dispatch<SetStateAction<string>>;
  setBusy: Dispatch<SetStateAction<boolean>>;
  setActivate: Dispatch<SetStateAction<boolean>>;
  setRegister: Dispatch<SetStateAction<boolean>>;
  enter: (
    s: ReaderSession & { token: string },
    offline?: boolean,
  ) => Promise<void>;
  enterGuest: () => void;
}) {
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
