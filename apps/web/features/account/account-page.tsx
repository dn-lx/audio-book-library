"use client";

// The sign-in, registration and guest page.
import Link from "next/link";
import {
  Leaf,
  ArrowRight,
  Headphones,
  BookOpen,
  Eye,
  GoogleLogo,
  EyeSlash,
} from "@phosphor-icons/react";
import {
  readerDetailsError,
  type ReaderSession,
} from "@audio-book-library/core";
import {
  signInWithEmail,
  signUpWithEmail,
  startGoogleSignIn,
} from "../../lib/supabase-auth";
import { api } from "./account-api";
import type { Dispatch, SetStateAction } from "react";

export function AccountPage({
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
}: {
  loading: boolean;
  invite: string;
  register: boolean;
  formVersion: number;
  setError: Dispatch<SetStateAction<string>>;
  authEnabled: boolean;
  legacy: boolean;
  setBusy: Dispatch<SetStateAction<boolean>>;
  revoke: () => Promise<void>;
  setNotice: Dispatch<SetStateAction<string>>;
  enter: (s: ReaderSession, offline?: boolean) => Promise<void>;
  setInvite: Dispatch<SetStateAction<string>>;
  setRegister: Dispatch<SetStateAction<boolean>>;
  showPassword: boolean;
  setShowPassword: Dispatch<SetStateAction<boolean>>;
  notice: string;
  error: string;
  busy: boolean;
  setLegacy: Dispatch<SetStateAction<boolean>>;
  setFormVersion: Dispatch<SetStateAction<number>>;
  enterGuest: () => Promise<void>;
}) {
  return (
    <main className="account-page">
      <div className="account-art" aria-hidden="true">
        <div className="account-orbit" />
        <Leaf weight="duotone" size={64} />
        <p>
          A little time.
          <br />
          <em>A world within.</em>
        </p>
        <span>
          <BookOpen /> Read at your pace <Headphones /> Listen a little closer
        </span>
      </div>
      <section className="account-panel">
        <div className="account-wordmark">
          <img
            src="/icons/pagechime.svg"
            alt=""
            width={32}
            height={32}
            className="brand-logo"
          />{" "}
          Pagechime.
        </div>
        <h1>
          {loading
            ? "Settling you in…"
            : invite || register
              ? "Make yourself at home."
              : "Welcome back."}
        </h1>
        {loading && (
          <div className="account-skeleton" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
        )}
        {!loading && (
          <form
            key={formVersion}
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              setError("");
              const form = e.currentTarget;
              const data = new FormData(form);
              const useLegacy = !authEnabled || legacy || !!invite;
              const value = (name: string) => String(data.get(name) || "");
              const reject = (name: string, message: string) => {
                setError(message);
                form
                  .querySelector<HTMLInputElement>(`[name="${name}"]`)
                  ?.focus();
              };
              if ((invite || register) && !value("displayName").trim())
                return reject("displayName", "Enter your name.");
              if (!value("username").trim())
                return reject(
                  "username",
                  useLegacy
                    ? "Enter your username or email."
                    : "Enter your email address.",
                );
              if (
                !useLegacy &&
                !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value("username").trim())
              )
                return reject(
                  "username",
                  "Enter a valid email address, like name@example.com.",
                );
              if (!value("password"))
                return reject("password", "Enter your password.");
              if (!useLegacy && register && value("password").length < 12)
                return reject(
                  "password",
                  "Use at least 12 characters for your password.",
                );
              const invalid = useLegacy
                ? readerDetailsError(
                    String(data.get("username") || ""),
                    String(data.get("password") || ""),
                    invite || register
                      ? String(data.get("displayName") || "")
                      : undefined,
                  )
                : null;
              if (invalid) {
                setError(invalid);
                return;
              }
              setBusy(true);
              try {
                if (localStorage.getItem("leaf.reader.logged-out"))
                  await revoke();
                const creating = !!invite || register;
                if (!useLegacy) {
                  const email = String(data.get("username") || ""),
                    password = String(data.get("password") || "");
                  if (register) {
                    const result = await signUpWithEmail(
                      email,
                      password,
                      String(data.get("displayName") || ""),
                    );
                    if ("needsConfirmation" in result) {
                      setNotice(
                        "Check your email to confirm your account, then sign in.",
                      );
                      return;
                    }
                    await enter(result.session);
                  } else await enter(await signInWithEmail(email, password));
                  return;
                }
                const received = await api<ReaderSession>(
                  invite ? "/activate" : register ? "/register" : "/login",
                  "POST",
                  {
                    username: data.get("username"),
                    password: data.get("password"),
                    displayName: data.get("displayName"),
                    invite,
                  },
                );
                if (creating) {
                  setInvite("");
                  setRegister(false);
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
                setError(e instanceof Error ? e.message : "Please try again.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {(invite || register) && (
              <label>
                Your name
                <input
                  name="displayName"
                  autoComplete="name"
                  maxLength={80}
                  required
                />
              </label>
            )}
            <label>
              {authEnabled && !legacy && !invite
                ? "Email"
                : authEnabled && register && !invite
                  ? "Username"
                  : "Username or email"}
              <input
                type={authEnabled && !legacy && !invite ? "email" : "text"}
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                minLength={3}
                maxLength={254}
                required
              />
            </label>
            <label htmlFor="reader-password">Password</label>
            <div className="password-field">
              <input
                id="reader-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete={
                  invite || register ? "new-password" : "current-password"
                }
                minLength={invite || register ? 12 : undefined}
                maxLength={256}
                required
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeSlash size={22} /> : <Eye size={22} />}
                <span>{showPassword ? "Hide" : "Show"}</span>
              </button>
            </div>
            {(invite || register) && (
              <p className="account-hint">At least 12 characters.</p>
            )}
            {notice && (
              <p role="status" className="account-hint">
                {notice}
              </p>
            )}
            {error && (
              <p role="alert" className="account-error">
                {error}
              </p>
            )}
            <button className="primary-button" disabled={busy}>
              {busy
                ? "A moment…"
                : invite || register
                  ? "Create account"
                  : "Sign in"}
              <ArrowRight />
            </button>
          </form>
        )}
        <div className="account-options">
          {authEnabled && !invite && (
            <>
              <button
                type="button"
                className="guest-button"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void startGoogleSignIn().catch((e) => {
                    setError(
                      e instanceof Error ? e.message : "Please try again.",
                    );
                    setBusy(false);
                  });
                }}
              >
                <GoogleLogo weight="bold" aria-hidden="true" /> Continue with
                Google
              </button>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => {
                  setLegacy((v) => !v);
                  setFormVersion((v) => v + 1);
                  setError("");
                  setNotice("");
                }}
              >
                {legacy ? "Use email" : "Use username"}
              </button>
            </>
          )}
          {!invite && (
            <button
              type="button"
              className="text-button"
              disabled={busy || loading}
              onClick={() => {
                setRegister((v) => !v);
                setFormVersion((v) => v + 1);
                setLegacy(false);
                setNotice("");
                setError("");
                setShowPassword(false);
              }}
            >
              {register ? "Sign in" : "Create account"}
            </button>
          )}
          <button
            type="button"
            className="guest-button"
            disabled={busy}
            onClick={() => void enterGuest()}
          >
            Continue as guest <ArrowRight />
          </button>
          <Link href="/about/" className="text-button">
            How PageChime works
          </Link>
        </div>
      </section>
    </main>
  );
}
