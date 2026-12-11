/**
 * Used by account-gate.tsx. Every path ends the same way: the Neon proof of sign-in
 * is exchanged with our reader API for a normal reader session.
 */
// Email and Google sign-in through Neon Auth. (The file keeps its old name so the move stays small.)
import { readerClient, type ReaderSession } from "@audio-book-library/core";
const reader = readerClient("/api/reader");
const pending = "pagechime.auth.oauth";

// Loaded on first use, so readers who never sign in this way do not download it.
async function auth() {
  const [{ createAuthClient }, { SupabaseAuthAdapter }] = await Promise.all([
    import("@neondatabase/neon-js/auth"),
    import("@neondatabase/neon-js/auth/vanilla/adapters"),
  ]);
  return createAuthClient(`${location.origin}/neon-auth`, { adapter: SupabaseAuthAdapter() });
}
const failed = (error: { message?: string } | null) =>
  Error(error?.message || "Sign-in could not be completed.");

export async function signUpWithEmail(email: string, password: string, displayName: string): Promise<{ needsConfirmation: true } | { session: ReaderSession }> {
  const { data, error } = await (await auth()).signUp({ email, password, options: { data: { name: displayName, full_name: displayName } } });
  if (error) throw failed(error);
  return data.session?.access_token ? { session: await reader.supabaseLogin(data.session.access_token) } : { needsConfirmation: true };
}
export async function signInWithEmail(email: string, password: string) {
  const client = await auth();
  const { data, error } = await client
    .signInWithPassword({ email, password })
    .catch((thrown: Error) => ({ data: { session: null }, error: thrown }));
  let session = data.session;
  // Neon can cancel its own session request right after a successful sign-in; ask once more.
  if (!session && /abort/i.test(error?.message ?? "")) session = (await client.getSession()).data.session;
  if (!session) throw failed(error);
  return reader.supabaseLogin(session.access_token);
}
export async function startGoogleSignIn() {
  const client = await auth();
  sessionStorage.setItem(pending, "1");
  const { error } = await client.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } });
  if (error) {
    sessionStorage.removeItem(pending);
    throw failed(error);
  }
}
/** Runs on page load to finish a Google sign-in after Google sends the browser back. */
export async function completeOAuthCallback(): Promise<ReaderSession | null> {
  if (!sessionStorage.getItem(pending)) return null;
  const client = await auth();
  const { data } = await client.getSession();
  sessionStorage.removeItem(pending);
  if (!data.session) throw Error("Sign-in expired. Please try again.");
  return reader.supabaseLogin(data.session.access_token);
}
