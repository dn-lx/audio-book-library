/**
 * The server's brain: accounts, sign-in, sessions, sync, audio jobs and admin tools.
 * It does not know which database it uses; a `Database` object is passed in.
 * Used by netlify/functions/reader.ts (web, Neon) and supabase/functions (mobile).
 */
import { validateNormalizedSource } from "../packages/core/src/source-package.ts";
import {
  normalizeReaderUsername,
  readerDetailsError,
} from "../packages/core/src/account-details.ts";
import { AUDIO_WORD_LIMIT, narrationFailureMessage, sourceChars, sourceWords } from "../packages/core/src/reader-account.ts";
/** This module runs only on the server. */
export interface Database {
  read<T = Record<string, unknown>>(
    table: string,
    filters?: Record<string, string>,
    select?: string,
  ): Promise<T[]>;
  insert(table: string, value: Record<string, unknown>): Promise<void>;
  update(
    table: string,
    filters: Record<string, string>,
    value: Record<string, unknown>,
  ): Promise<boolean>;
  remove(table: string, filters: Record<string, string>): Promise<void>;
  rpc<T>(name: string, args: Record<string, unknown>): Promise<T>;
}
export type Account = {
  id: string;
  username: string;
  display_name: string;
  role: "admin" | "reader";
  active: boolean;
  password_hash: string | null;
  session_version: number;
};
const encoder = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(b))
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
const bytes = (s: string) =>
  new Uint8Array(s.match(/../g)!.map((x) => parseInt(x, 16)));
export const token = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const digest = async (s: string) =>
  hex(await crypto.subtle.digest("SHA-256", encoder.encode(s)));
/** Passwords are never stored, only a deliberately slow one-way scramble of them. */
export async function passwordHash(password: string, salt = token()) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: bytes(salt) },
    key,
    256,
  );
  return `pbkdf2-sha256$600000$${salt}$${hex(bits)}`;
}
export async function passwordMatches(password: string, encoded: string) {
  const parts = encoded.split("$");
  if (
    parts.length !== 4 ||
    parts[0] !== "pbkdf2-sha256" ||
    parts[1] !== "600000" ||
    !/^[0-9a-f]{64}$/.test(parts[2]) ||
    !/^[0-9a-f]{64}$/.test(parts[3])
  )
    return false;
  const result = await passwordHash(password, parts[2]);
  let diff = 0;
  for (let i = 0; i < result.length; i++)
    diff |= result.charCodeAt(i) ^ encoded.charCodeAt(i);
  return diff === 0;
}
/** One client per IPv4 address or IPv6 /64, the block a single connection usually holds. */
/** One home connection owns many IPv6 addresses, so limits count the shared first half. */
export function addressKey(address: string) {
  if (!address.includes(":") || address.includes(".")) return address;
  const [head, tail] = address.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const gap = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  return [...left, ...Array<string>(gap).fill("0"), ...right]
    .slice(0, 4)
    .map((part) => part.replace(/^0+(?=.)/, ""))
    .join(":");
}
/** The visitor address the web proxy forwards, if it looks like one. */
const forwarded = (req: Request) => {
  const value = req.headers.get("x-reader-client-ip");
  return value && /^[0-9a-fA-F.:]{2,45}$/.test(value) ? value : null;
};
const dummy = "pbkdf2-sha256$600000$" + "0".repeat(64) + "$" + "0".repeat(64);
const clean = (a: Account) => ({
  id: a.id,
  username: a.username,
  displayName: a.display_name,
  role: a.role,
});
export class DatabaseFailure extends Error {
  constructor(public code: string) {
    super("Database request failed");
  }
}
class Failure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const fail = (status: number, message: string): never => {
  throw new Failure(status, message);
};
const text = (x: unknown, max: number) =>
  typeof x === "string" && x.length <= max
    ? x
    : fail(400, "Check the supplied details.");
const uuid = (x: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
/** The Supabase version of `Database`. The web app uses neon-database.ts instead. */
export function restDatabase(url: string, secret: string): Database {
  async function call(path: string, method = "GET", body?: unknown, representation = false) {
    const response = await fetch(`${url}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: secret,
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
        Prefer: representation ? "return=representation" : "return=minimal",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new DatabaseFailure(
        typeof error.code === "string" ? error.code : "unknown",
      );
    }
    return response.status === 204 ||
      response.headers.get("content-length") === "0"
      ? null
      : JSON.parse((await response.text()) || "null");
  }
  const query = (f: Record<string, string> = {}) =>
    new URLSearchParams(
      Object.fromEntries(Object.entries(f).map(([k, v]) => [k, `eq.${v}`])),
    );
  return {
    read: async <T>(table: string, f = {}, select = "*") => {
      const rows: T[] = [];
      const q = query(f);
      q.set("select", select);
      q.set("limit", "500");
      q.set(
        "order",
        table === "book_reader_state"
          ? "key"
          : table === "book_reader_accounts"
            ? "id"
            : table === "book_narration_jobs" ? "created_at"
              : table === "narration_engines" ? "id" : "token_hash",
      );
      for (;;) {
        q.set("offset", String(rows.length));
        const response = await fetch(`${url}/rest/v1/${table}?${q}`, {
          headers: {
            apikey: secret,
            Authorization: `Bearer ${secret}`,
            Prefer: "count=exact",
          },
          signal: AbortSignal.timeout(12000),
        });
        if (!response.ok) throw new Error("Database request failed");
        const total = Number(
          response.headers.get("content-range")?.split("/")[1],
        );
        const page = (await response.json()) as T[];
        if (!Number.isFinite(total) || !Array.isArray(page))
          throw new Error("Incomplete database response");
        rows.push(...page);
        if (rows.length >= total) return rows;
        if (!page.length) throw new Error("Incomplete database response");
      }
    },
    insert: async (t, v) => {
      await call(t, "POST", v);
    },
    update: async (t, f, v) => {
      const rows = await call(`${t}?${query(f)}`, "PATCH", v, true);
      return Array.isArray(rows) && rows.length > 0;
    },
    remove: async (t, f) => {
      await call(`${t}?${query(f)}`, "DELETE");
    },
    rpc: async <T>(n: string, a: Record<string, unknown>) =>
      (await call(`rpc/${n}`, "POST", a)) as T,
  };
}
export type SupabaseUser = { id: string; email?: string; user_metadata?: { full_name?: string; name?: string } };
export type ReaderAuthConfig = { supabaseUrl?: string; supabaseAnonKey?: string; serviceRoleKey?: string; verifySupabaseUser?: (token: string) => Promise<SupabaseUser | null>; workerSecret?: string; modalWebhookUrl?: string; storageSignUpload?: (path: string) => Promise<string>; storageSignDownload?: (path: string) => Promise<string> };
type JobRow = { id: string; account_id: string; book_id: string; title: string; author: string; engine: string; voice_preset: string | null; source_json: unknown; status: string; progress_pct: number; current_chapter: string; worker_kind: string | null; error: string | null; result_zip_path: string | null; char_count: number; quoted_usd: number | string; charged_usd: number | string; engine_used: string | null; created_at: string; updated_at: string };
const jobFields = "id,account_id,book_id,title,author,engine,voice_preset,status,progress_pct,current_chapter,worker_kind,error,result_zip_path,char_count,quoted_usd,charged_usd,engine_used,created_at,updated_at";
const presentJob = (r: JobRow) => ({ id: r.id, bookId: r.book_id, title: r.title, author: r.author, engine: r.engine, ...(r.voice_preset != null ? { voicePreset: r.voice_preset } : {}), status: r.status, progressPct: r.progress_pct, currentChapter: r.current_chapter, ...(r.worker_kind != null ? { workerKind: r.worker_kind } : {}), ...(r.error != null ? { error: narrationFailureMessage(r.error) } : {}), charCount: r.char_count ?? 0, quotedUsd: Number(r.quoted_usd ?? 0), chargedUsd: Number(r.charged_usd ?? 0), ...(r.engine_used != null ? { engineUsed: r.engine_used } : {}), createdAt: r.created_at, updatedAt: r.updated_at });
type EngineRow = { id: string; label: string; voices: { id: string; label: string }[]; usd_per_10k_chars: number | string; text_destination: string };
const workerEngines = ["qwen", "qwen-audio-plus"];
const statuses = ["queued", "synthesizing", "aligning", "packaging", "ready", "failed"];
const refusals: Record<string, [number, string]> = {
  busy: [429, "All resources are currently in use. Your book is saved — please try again later."],
  active_limit: [429, "All resources are currently in use. Your book is saved — please try again later."],
  duplicate_job: [409, "Audio for this book and voice is already being created."],
  daily_limit: [429, "You have reached today's audio creation limit. Your book is saved — please try again tomorrow."],
  unverified: [403, "Audio generation needs a verified email sign-in. Your book is saved."],
  too_long: [400, "This book is longer than the 5,000 word limit for audio. Your book is saved and you can read it."],
  bad_engine: [400, "This voice is not available. Choose another voice. Your book is saved."],
  price_changed: [409, "The price for this book has changed. Check the new price and try again. Your book is saved."],
  insufficient_credit: [402, "You do not have enough audio credit for this book. Your book is saved."],
};
const refuse = (code: string, extra: Record<string, unknown> = {}) => json({ error: refusals[code][1], code, ...extra }, refusals[code][0]);
/** Returns one function that takes a web request and returns the answer. All routes are inside. */
export function createReaderApi(db: Database, pepper: string, config: ReaderAuthConfig = {}) {
  const capacity = (account: string) => db.rpc<{ limit: number; free: number }>("book_narration_capacity", { p_account: account });
  /** Wakes the audio worker. Does nothing when no worker address is configured. */
  function dispatch(jobId: string) {
    if (!config.modalWebhookUrl) return;
    try {
      const sent = fetch(config.modalWebhookUrl, { method: "POST", headers: { "Content-Type": "application/json", "X-Worker-Secret": config.workerSecret || "" }, body: JSON.stringify({ jobId }), signal: AbortSignal.timeout(10000) }).catch(() => {});
      const runtime = (globalThis as any).EdgeRuntime;
      if (runtime?.waitUntil) runtime.waitUntil(sent); // Keeps the Edge Function alive after the response.
    } catch { /* Queueing succeeds even if notification fails. */ }
  }
  async function allow(scope: string, limit: number) {
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(pepper),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const hashed = hex(
      await crypto.subtle.sign("HMAC", key, encoder.encode(scope)),
    );
    return db.rpc<boolean>("book_reader_consume_attempt", {
      p_key: hashed,
      p_limit: limit,
    });
  }
  /**
   * Sign-in limits, narrowest first. A refused request stops at the first full
   * bucket, so it cannot use up the buckets that other visitors share.
   * `peer` is the address that connected to the API and cannot be chosen by the
   * caller. `claimed` is the visitor address forwarded by the web proxy; anyone
   * calling the API directly can invent it, so it is only counted under the peer
   * that sent it and the peer keeps its own ceiling.
   */
  async function rate(peer: string, claimed: string | null, username: string, registration = false) {
    const from = addressKey(peer);
    const visitor = claimed ? `${from}|${addressKey(claimed)}` : from;
    const scopes: Array<readonly [string, number]> = [[`ip:${visitor}`, 60]];
    if (registration) scopes.push([`register:ip:${visitor}`, 5]);
    scopes.push([`user:${username}|${visitor}`, 10]);
    if (claimed) {
      scopes.push([`peer:${from}`, 600]);
      if (registration) scopes.push([`register:peer:${from}`, 50]);
    }
    scopes.push([`user:${username}`, 50]);
    if (registration) scopes.push(["register:global", 100]);
    scopes.push(["global", 1000]);
    for (const [scope, limit] of scopes)
      if (!(await allow(scope, limit)))
        fail(429, "Please wait a little before trying again.");
  }
  /** Every private route starts here. Only a fingerprint of the token is stored, so a leaked database cannot be used to sign in. */
  async function authenticate(req: Request) {
    const bearer = req.headers
      .get("authorization")
      ?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    if (!bearer) return fail(401, "Please sign in.");
    const hash = await digest(bearer);
    const [s] = await db.read<{
      account_id: string;
      expires_at: string;
      session_version: number;
    }>("book_reader_sessions", { token_hash: hash });
    if (!s || Date.parse(s.expires_at) <= Date.now())
      return fail(401, "Please sign in again.");
    const [a] = await db.read<Account>("book_reader_accounts", {
      id: s.account_id,
    });
    if (!a?.active || a.session_version !== s.session_version)
      return fail(401, "Please sign in again.");
    return { account: a, hash, expiresAt: s.expires_at };
  }
  /** Creates a new 7 day sign-in. */
  async function session(a: Account) {
    const secret = token(),
      expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
    if (
      !(await db.rpc<boolean>("book_reader_issue_session", {
        p_hash: await digest(secret),
        p_account: a.id,
        p_expires: expiresAt,
        p_version: a.session_version,
      }))
    )
      return fail(401, "Please sign in again.");
    return json({ account: clean(a), token: secret, expiresAt });
  }
  return async (req: Request, ip = "unknown") => {
    try {
      const path =
        new URL(req.url).pathname
          .replace(/^.*\/book-reader-api/, "")
          .replace(/^\/api\/reader/, "") || "/me";
      if (req.method === "OPTIONS") return new Response(null, { status: 405 }); // Native has no CORS; web uses its same-origin BFF.
      if (path === "/auth/config" && req.method === "GET")
        return json({ supabaseUrl: config.supabaseUrl || "", supabaseAnonKey: config.supabaseAnonKey || "", googleEnabled: Boolean(config.supabaseUrl && config.supabaseAnonKey) });
      if (path === "/auth/supabase" && req.method === "POST") {
        const raw = await req.text();
        if (raw.length > 16384) return fail(413, "Request is too large.");
        const body = JSON.parse(raw);
        if (!body || typeof body.accessToken !== "string" || !body.accessToken || body.accessToken.length > 12000) return fail(400, "Invalid request.");
        await rate(ip, forwarded(req), await digest(body.accessToken));
        let user: SupabaseUser | null = null;
        if (config.verifySupabaseUser) user = await config.verifySupabaseUser(body.accessToken);
        else if (config.supabaseUrl && (config.serviceRoleKey || config.supabaseAnonKey)) {
          const response = await fetch(`${config.supabaseUrl}/auth/v1/user`, { headers: { Authorization: `Bearer ${body.accessToken}`, apikey: (config.serviceRoleKey || config.supabaseAnonKey)! }, signal: AbortSignal.timeout(12000) });
          if (response.ok) user = await response.json();
        }
        if (!user || typeof user.id !== "string" || !uuid(user.id)) return fail(401, "Please sign in again.");
        let [account] = await db.read<Account>("book_reader_accounts", { supabase_user_id: user.id });
        if (!account) {
          const displayName = [user.user_metadata?.full_name, user.user_metadata?.name, user.email, "Reader"].find(x => typeof x === "string" && x.trim())!.trim().slice(0, 80);
          const base = (user.email?.split("@")[0] || displayName).toLowerCase().replace(/[^a-z0-9_.-]/g, "").replace(/^[^a-z0-9]+/, "").slice(0, 24) || "reader";
          for (let attempt = 0; attempt < 5 && !account; attempt++) {
            const username = `${base.padEnd(3, "0")}-${token().slice(0, 10)}`;
            const candidate: Account & { supabase_user_id: string; email: string | null } = { id: crypto.randomUUID(), username, display_name: displayName, role: "reader", active: true, session_version: 0, password_hash: null, supabase_user_id: user.id, email: typeof user.email === "string" ? user.email.slice(0, 254) : null };
            try { await db.insert("book_reader_accounts", candidate); account = candidate; }
            catch (e) {
              if (!(e instanceof DatabaseFailure) || e.code !== "23505") throw e;
              [account] = await db.read<Account>("book_reader_accounts", { supabase_user_id: user.id });
            }
          }
        }
        if (!account?.active) return fail(401, "Please sign in again.");
        return session(account);
      }
      if (
        (path === "/login" || path === "/activate" || path === "/register") &&
        req.method === "POST"
      ) {
        const raw = await req.text();
        if (raw.length > 4096) return fail(413, "Request is too large.");
        const b = JSON.parse(raw);
        if (!b || typeof b !== "object" || Array.isArray(b))
          return fail(400, "Invalid request.");
        const username = normalizeReaderUsername(text(b.username, 254)),
          password = text(b.password, 256);
        await rate(ip, forwarded(req), username, path === "/register");
        const name =
          path === "/login" ? undefined : text(b.displayName, 80).trim();
        const detailsError = readerDetailsError(username, password, name);
        if (detailsError) return fail(400, detailsError);
        if (path === "/register") {
          const a: Account = {
            id: crypto.randomUUID(),
            username,
            display_name: name!,
            role: "reader",
            active: true,
            session_version: 0,
            password_hash: await passwordHash(password),
          };
          try {
            await db.insert("book_reader_accounts", a);
          } catch (error) {
            if (error instanceof DatabaseFailure && error.code === "23505")
              return fail(
                409,
                "This username or email is already in use. Try signing in, or choose another.",
              );
            throw error;
          }
          return session(a);
        }
        if (path === "/activate") {
          const invite = text(b.invite, 64),
            name = text(b.displayName, 80).trim();
          if (!/^[a-f0-9]{64}$/.test(invite) || !name)
            return fail(400, "Check your invitation and account details.");
          let id: string | null;
          try {
            id = await db.rpc<string | null>("book_reader_claim_invite", {
              p_hash: await digest(invite),
              p_username: username,
              p_name: name,
              p_password: await passwordHash(password),
            });
          } catch {
            return fail(
              400,
              "This invitation or username could not be accepted.",
            );
          }
          if (!id)
            return fail(
              400,
              "This invitation or username could not be accepted.",
            );
          const [a] = await db.read<Account>("book_reader_accounts", { id });
          return session(a);
        }
        const [a] = await db.read<Account>("book_reader_accounts", {
          username,
        });
        const matches = await passwordMatches(
          password,
          a?.password_hash || dummy,
        );
        if (!a?.active || !matches)
          return fail(401, "The username or password could not be accepted.");
        return session(a);
      }
      if (path.startsWith("/worker/")) {
        const supplied = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
        if (!config.workerSecret || !supplied) return fail(401, "Worker authentication required.");
        const expectedHash = await digest(config.workerSecret), suppliedHash = await digest(supplied);
        let diff = 0;
        for (let i = 0; i < expectedHash.length; i++) diff |= expectedHash.charCodeAt(i) ^ suppliedHash.charCodeAt(i);
        if (diff) return fail(401, "Worker authentication required.");
        if (path === "/worker/claim" && req.method === "POST") {
          const b = await req.json();
          if (!b || typeof b !== "object" || Array.isArray(b) || (b.workerKind !== undefined && (typeof b.workerKind !== "string" || b.workerKind.length > 100))) return fail(400, "Invalid request.");
          const rows = await db.read<JobRow>("book_narration_jobs", { status: "queued" });
          rows.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
          const row = rows[0];
          if (!row) return json({ job: null });
          if (!config.storageSignUpload) return fail(503, "Storage is unavailable.");
          const resultZipPath = `${row.id}.zip`;
          const uploadUrl = await config.storageSignUpload(resultZipPath);
          const updated = { status: "synthesizing", worker_kind: b.workerKind || "colab", updated_at: new Date().toISOString() };
          if (!(await db.update("book_narration_jobs", { id: row.id, status: "queued" }, updated))) return json({ job: null });
          return json({ job: presentJob({ ...row, ...updated }), source: row.source_json, resultZipPath, uploadUrl });
        }
        const match = path.match(/^\/worker\/jobs\/([a-f0-9-]+)$/);
        if (match && uuid(match[1]) && req.method === "PATCH") {
          const b = await req.json();
          if (!b || typeof b !== "object" || Array.isArray(b) || !Object.keys(b).length || Object.keys(b).some(k => !["status", "progressPct", "currentChapter", "resultZipPath", "error", "engineUsed", "computeSeconds"].includes(k)) || (b.engineUsed !== undefined && !workerEngines.includes(b.engineUsed)) || (b.computeSeconds !== undefined && (typeof b.computeSeconds !== "number" || !Number.isFinite(b.computeSeconds) || b.computeSeconds < 0 || b.computeSeconds > 1000000)) || (b.status !== undefined && !statuses.includes(b.status)) || (b.progressPct !== undefined && (!Number.isInteger(b.progressPct) || b.progressPct < 0 || b.progressPct > 100)) || (b.currentChapter !== undefined && (typeof b.currentChapter !== "string" || b.currentChapter.length > 500)) || (b.error !== undefined && (typeof b.error !== "string" || b.error.length > 2000)) || (b.resultZipPath !== undefined && b.resultZipPath !== `${match[1]}.zip`)) return fail(400, "Invalid job update.");
          const changes: Record<string, unknown> = { updated_at: new Date().toISOString() };
          for (const [key, column] of Object.entries({ status: "status", progressPct: "progress_pct", currentChapter: "current_chapter", resultZipPath: "result_zip_path", error: "error", engineUsed: "engine_used", computeSeconds: "compute_seconds" })) if (b[key] !== undefined) changes[column] = b[key];
          const [current] = await db.read<JobRow>("book_narration_jobs", { id: match[1] }, "id,status");
          if (!current) return fail(404, "Job not found.");
          if (current.status === "ready" || current.status === "failed" || !(await db.update("book_narration_jobs", { id: match[1], status: current.status }, changes))) return fail(409, "This job is no longer active.");
          return json({ ok: true });
        }
        return json({ error: "This address was not found." }, 404);
      }
      const { account: a, hash, expiresAt } = await authenticate(req);
      if (path === "/jobs" && req.method === "POST") {
        const raw = await req.text();
        if (encoder.encode(raw).length > 512000) return fail(413, "Request is too large.");
        const b = JSON.parse(raw);
        if (!b || typeof b !== "object" || Array.isArray(b) || typeof b.bookId !== "string" || !b.bookId.trim() || b.bookId.length > 160 || typeof b.engine !== "string" || !b.engine || b.engine.length > 100 || (b.voicePreset !== undefined && (typeof b.voicePreset !== "string" || b.voicePreset.length > 200)) || (b.acceptedUsd !== undefined && (typeof b.acceptedUsd !== "number" || !Number.isFinite(b.acceptedUsd) || b.acceptedUsd < 0 || b.acceptedUsd > 100000))) return fail(400, "Invalid job.");
        let source;
        try { source = validateNormalizedSource(b.source); } catch { return fail(400, "Invalid book source."); }
        // The worker speaks each chapter's text; validation guarantees text === paragraphs.join("\n\n").
        const words = sourceWords(source);
        if (words > AUDIO_WORD_LIMIT) return refuse("too_long");
        const now = new Date().toISOString();
        // The price is computed in SQL from this server-side count and the catalog rate; the browser only accepts it.
        const row: JobRow = { id: crypto.randomUUID(), account_id: a.id, book_id: b.bookId, title: source.title, author: source.author, engine: b.engine, voice_preset: b.voicePreset ?? null, source_json: source, status: "queued", progress_pct: 0, current_chapter: "", result_zip_path: null, worker_kind: null, error: null, char_count: sourceChars(source), quoted_usd: 0, charged_usd: 0, engine_used: null, created_at: now, updated_at: now };
        const result = await db.rpc<string>("book_narration_admit_job", { p_job: { ...row, accepted_usd: b.acceptedUsd ?? null } });
        if (result === "inactive") return fail(401, "Please sign in again.");
        if (result === "busy") return refuse(result, { capacity: await capacity(a.id) });
        if (["unverified", "active_limit", "duplicate_job", "daily_limit", "bad_engine", "price_changed", "insufficient_credit"].includes(result)) return refuse(result);
        if (result !== "created") return fail(503, "The reader service is temporarily unavailable.");
        dispatch(row.id);
        const [created] = await db.read<JobRow>("book_narration_jobs", { id: row.id }, jobFields);
        return json({ job: presentJob(created ?? row) });
      }
      if (path === "/narration/engines" && req.method === "GET") {
        const rows = await db.read<EngineRow>("narration_engines", { enabled: "true" }, "id,label,voices,usd_per_10k_chars,text_destination");
        const preferred = (id: string) => Number(id === "qwen-audio-plus");
        rows.sort((a, b) => preferred(b.id) - preferred(a.id) || a.id.localeCompare(b.id));
        return json({
          engines: rows.map(e => ({ id: e.id, label: e.label, voices: (Array.isArray(e.voices) ? e.voices : []).map(v => ({ id: v.id, label: v.label })), usdPer10kChars: Number(e.usd_per_10k_chars), textDestination: e.text_destination })),
          creditUsd: Number(await db.rpc("book_credit_balance", { p_account: a.id })),
          free: a.role === "admin",
        });
      }
      if (path === "/jobs" && req.method === "GET") {
        await db.rpc("book_narration_sweep", {});
        const rows = await db.read<JobRow>("book_narration_jobs", { account_id: a.id }, jobFields);
        const stale = Date.now() - 120000;
        for (const r of rows) {
          if (r.status !== "queued" || Date.parse(r.updated_at) >= stale) continue;
          const updatedAt = new Date().toISOString();
          if (!(await db.update("book_narration_jobs", { id: r.id, status: "queued", updated_at: r.updated_at }, { updated_at: updatedAt }))) continue;
          r.updated_at = updatedAt;
          dispatch(r.id); // Recover from a lost or failed dispatch.
        }
        rows.sort((x, y) => y.created_at.localeCompare(x.created_at));
        return json({ jobs: rows.map(presentJob), capacity: await capacity(a.id) });
      }
      const bundle = path.match(/^\/jobs\/([a-f0-9-]+)\/bundle$/);
      if (bundle && uuid(bundle[1]) && req.method === "GET") {
        const [row] = await db.read<JobRow>("book_narration_jobs", { id: bundle[1], account_id: a.id }, jobFields);
        if (!row || row.status !== "ready" || !row.result_zip_path) return fail(404, "Bundle not found.");
        if (!config.storageSignDownload) return fail(503, "Storage is unavailable.");
        return json({ url: await config.storageSignDownload(row.result_zip_path) });
      }

      if (path === "/me" && req.method === "GET")
        return json({ account: clean(a), expiresAt });
      if (path === "/logout" && req.method === "POST") {
        await db.remove("book_reader_sessions", { token_hash: hash });
        return json({ ok: true });
      }
      if (path === "/state" && req.headers.get("x-reader-account") !== a.id)
        return fail(403, "The reader account changed. Please reload.");
      if (path === "/state" && req.method === "GET")
        return json({
          items: await db.read(
            "book_reader_state",
            { account_id: a.id },
            "key,value,revision",
          ),
        });
      if (path === "/state" && req.method === "PUT") {
        const raw = await req.text();
        if (raw.length > 24000) return fail(413, "This note is too long.");
        const b = JSON.parse(raw);
        if (!b || typeof b !== "object" || Array.isArray(b))
          return fail(400, "Invalid request.");
        const key = text(b.key, 180);
        if (
          !/^(bookmark|note|progress)\.[A-Za-z0-9_.-]{1,160}$/.test(key) ||
          !Number.isInteger(b.revision) ||
          b.revision < 0 ||
          b.revision > 2147483646 ||
          b.value === undefined
        )
          return fail(400, "Invalid reading data.");
        if (b.value !== null) {
          const v = b.value;
          if (typeof v !== "object" || Array.isArray(v))
            return fail(400, "Invalid reading data.");
          if (
            key.startsWith("note.") &&
            (typeof v.body !== "string" || v.body.length > 10000)
          )
            return fail(400, "A note needs text (up to 10,000 characters).");
          if (
            typeof v.bookId !== "string" ||
            v.bookId.length > 160 ||
            !Number.isInteger(v.page) ||
            v.page < 1 ||
            !Number.isInteger(v.chapter) ||
            v.chapter < 0 ||
            typeof v.time !== "number" ||
            !Number.isFinite(v.time) ||
            v.time < 0
          )
            return fail(400, "Invalid reading position.");
          const integer = (n: unknown) =>
            Number.isSafeInteger(n) && Number(n) >= 0;
          if (
            v.quote !== undefined &&
            (typeof v.quote !== "string" || v.quote.length > 2000)
          )
            return fail(
              400,
              "A quotation must be text up to 2,000 characters.",
            );
          if (v.kind !== undefined && !["note", "highlight"].includes(v.kind))
            return fail(400, "Invalid note type.");
          for (const field of ["segment", "offset", "endSegment", "endOffset"])
            if (v[field] !== undefined && !integer(v[field]))
              return fail(400, "Invalid text selection.");
          if (
            v.endSegment !== undefined &&
            v.segment !== undefined &&
            (v.endSegment < v.segment ||
              (v.endSegment === v.segment &&
                (v.endOffset ?? 0) < (v.offset ?? 0)))
          )
            return fail(400, "Invalid text selection.");
          if (
            ["segment", "offset", "endSegment", "endOffset"].some(
              (k) => v[k] !== undefined,
            ) &&
            !["segment", "offset", "endSegment", "endOffset"].every((k) =>
              integer(v[k]),
            )
          )
            return fail(400, "Incomplete text selection.");
          if (v.reading !== undefined) {
            const a = v.reading;
            if (
              !a ||
              typeof a !== "object" ||
              Array.isArray(a) ||
              !integer(a.chapter) ||
              !integer(a.segment) ||
              !integer(a.offset)
            )
              return fail(400, "Invalid reading anchor.");
          }
        }
        if (!(await allow(`write:${a.id}`, 1200)))
          return fail(429, "Syncing is paused for a few minutes. Your changes are kept on this device.");
        let revision: number | null;
        try {
          revision = await db.rpc<number | null>("book_reader_write_state", {
            p_account: a.id,
            p_key: key,
            p_value: b.value,
            p_revision: b.revision,
          });
        } catch (error) {
          if (error instanceof DatabaseFailure && error.code === "BR001")
            return fail(
              413,
              "Your account's saved notes and bookmarks are full. Delete some to sync new ones.",
            );
          throw error;
        }
        if (!revision)
          return fail(
            409,
            "This item changed on another device. Your local copy has been kept.",
          );
        return json({ revision });
      }
      if (path.startsWith("/admin/")) {
        if (a.role !== "admin")
          return fail(403, "Administrator access is required.");
        if (path === "/admin/accounts" && req.method === "GET") {
          const accounts = await db.read<{ id: string }>(
            "book_reader_accounts",
            {},
            "id,username,display_name,role,active,created_at",
          );
          return json({
            accounts: await Promise.all(
              accounts.map(async (x) => ({
                ...x,
                creditUsd: Number(await db.rpc("book_credit_balance", { p_account: x.id })),
              })),
            ),
          });
        }
        const credit = path.match(/^\/admin\/accounts\/([a-f0-9-]+)\/credit$/);
        if (credit && uuid(credit[1]) && req.method === "POST") {
          const b = await req.json();
          const amount = b?.amountUsd;
          if (
            typeof amount !== "number" ||
            !Number.isFinite(amount) ||
            amount === 0 ||
            Math.abs(amount) > 1000 ||
            Math.round(amount * 1e4) / 1e4 !== amount
          )
            return fail(400, "Enter a non-zero amount up to 1,000 USD with at most 4 decimals.");
          const [target] = await db.read("book_reader_accounts", { id: credit[1] }, "id");
          if (!target) return fail(404, "Account not found.");
          const balance = await db.rpc<number | string | null>("book_credit_adjust", { p_account: credit[1], p_amount: amount });
          if (balance == null) return fail(400, "Audio credit cannot go below zero.");
          return json({ creditUsd: Number(balance) });
        }
        if (path === "/admin/invites" && req.method === "POST") {
          const secret = token();
          await db.insert("book_reader_invites", {
            token_hash: await digest(secret),
            role: "reader",
            created_by: a.id,
            expires_at: new Date(Date.now() + 48 * 3600000).toISOString(),
          });
          return json({ invite: secret });
        }
        const id = path.slice("/admin/accounts/".length);
        if (
          path.startsWith("/admin/accounts/") &&
          req.method === "PATCH" &&
          uuid(id)
        ) {
          const b = await req.json();
          if (
            !b ||
            typeof b !== "object" ||
            Array.isArray(b) ||
            typeof b.active !== "boolean" ||
            id === a.id
          )
            return fail(400, "You cannot change your own access here.");
          await db.rpc("book_reader_set_access", {
            p_account: id,
            p_active: b.active,
          });
          return json({ ok: true });
        }
      }
      return json({ error: "This address was not found." }, 404);
    } catch (e) {
      if (e instanceof Failure) return json({ error: e.message }, e.status);
      if (e instanceof SyntaxError)
        return json({ error: "Invalid request." }, 400);
      return json(
        { error: "The reader service is temporarily unavailable." },
        503,
      );
    }
  };
}
