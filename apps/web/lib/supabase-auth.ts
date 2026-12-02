import { readerClient, type ReaderSession } from "@pagechime/core";
const reader = readerClient("/api/reader");
const verifierKey = "pagechime.auth.pkce";
async function config() {
  const c = await reader.authConfig();
  if (!c.supabaseUrl || !c.supabaseAnonKey) throw Error("Email sign-in is unavailable.");
  return c;
}
async function auth(path: string, body: object) {
  const c = await config();
  const response = await fetch(`${c.supabaseUrl}/auth/v1/${path}`, { method: "POST", headers: { apikey: c.supabaseAnonKey, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw Error(data.error_description || data.msg || data.message || "Sign-in could not be completed.");
  return data;
}
export async function signUpWithEmail(email: string, password: string, displayName: string): Promise<{ needsConfirmation: true } | { session: ReaderSession }> {
  const result = await auth("signup", { email, password, data: { full_name: displayName } });
  return result.access_token ? { session: await reader.supabaseLogin(result.access_token) } : { needsConfirmation: true };
}
export async function signInWithEmail(email: string, password: string) {
  const result = await auth("token?grant_type=password", { email, password });
  if (!result.access_token) throw Error("Sign-in could not be completed.");
  return reader.supabaseLogin(result.access_token);
}
function base64url(bytes: Uint8Array) { return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
export async function startGoogleSignIn() {
  const c = await config();
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  sessionStorage.setItem(verifierKey, verifier);
  const url = new URL(`${c.supabaseUrl}/auth/v1/authorize`);
  url.search = new URLSearchParams({ provider: "google", redirect_to: location.origin + location.pathname, code_challenge: challenge, code_challenge_method: "s256" }).toString();
  location.assign(url.toString());
}
export async function completeOAuthCallback(): Promise<ReaderSession | null> {
  const url = new URL(location.href), fragment = new URLSearchParams(url.hash.slice(1));
  const code = url.searchParams.get("code"), accessToken = fragment.get("access_token");
  if (!code && !accessToken) return null;
  url.searchParams.delete("code");
  if (accessToken) url.hash = "";
  history.replaceState(null, "", url.pathname + url.search + url.hash);
  if (code) {
    const verifier = sessionStorage.getItem(verifierKey);
    sessionStorage.removeItem(verifierKey);
    if (!verifier) throw Error("Sign-in expired. Please try again.");
    const result = await auth("token?grant_type=pkce", { auth_code: code, code_verifier: verifier });
    if (!result.access_token) throw Error("Sign-in could not be completed.");
    return reader.supabaseLogin(result.access_token);
  }
  if (!sessionStorage.getItem(verifierKey)) throw Error("Sign-in expired. Please try again.");
  sessionStorage.removeItem(verifierKey);
  return reader.supabaseLogin(accessToken!);
}
