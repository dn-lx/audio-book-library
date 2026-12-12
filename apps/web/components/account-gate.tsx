"use client";
/**
 * The sign-in screen, and the keeper of the session. Used by app/page.tsx.
 * Once someone is signed in (or chooses guest) it creates their device storage,
 * starts cloud sync and hands both to the rest of the app through useAccount().
 */
import { type ReactNode } from "react";
import { AccountContext } from "../lib/account";
import { AccountPage } from "../features/account/account-page";
import { useAccountSession } from "../features/account/use-account-session";
export default function AccountGate({ children }: { children: ReactNode }) {
  const {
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
  } = useAccountSession();
  if ((session || guest) && storage)
    return (
      <AccountContext.Provider
        value={{
          account: session?.account ?? null,
          isGuest: guest,
          requestAccount,
          storage,
          logout,
          syncMessage,
          cloudVersion,
          keepLocalChanges: async () => {
            await engine.current?.keepLocalChanges();
            setSyncMessage(engine.current?.error || "");
          },
          takeCloudChanges: async () => {
            await engine.current?.takeCloudChanges();
            setSyncMessage(engine.current?.error || "");
          },
        }}
      >
        {children}
      </AccountContext.Provider>
    );
  return (
    <AccountPage
      loading={loading}
      invite={invite}
      register={register}
      formVersion={formVersion}
      setError={setError}
      authEnabled={authEnabled}
      legacy={legacy}
      setBusy={setBusy}
      revoke={revoke}
      setNotice={setNotice}
      enter={enter}
      setInvite={setInvite}
      setRegister={setRegister}
      showPassword={showPassword}
      setShowPassword={setShowPassword}
      notice={notice}
      error={error}
      busy={busy}
      setLegacy={setLegacy}
      setFormVersion={setFormVersion}
      enterGuest={enterGuest}
    />
  );
}
