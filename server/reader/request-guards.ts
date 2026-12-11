// Shared steps of the API: rate limits, session check, new session and waking the audio worker.
import { type Database, type Account, clean } from "./database.ts";
import { encoder, hex, digest, token } from "./secrets.ts";
import { addressKey, fail, json } from "./http.ts";
import type { ReaderAuthConfig } from "./auth-config.ts";

export function createRequestGuards({
  db,
  config,
  pepper,
}: {
  db: Database;
  config: ReaderAuthConfig;
  pepper: string;
}) {
  const capacity = (account: string) =>
    db.rpc<{ limit: number; free: number }>("book_narration_capacity", {
      p_account: account,
    });
  /** Wakes the audio worker. Does nothing when no worker address is configured. */
  function dispatch(jobId: string) {
    if (!config.modalWebhookUrl) return;
    try {
      const sent = fetch(config.modalWebhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Worker-Secret": config.workerSecret || "",
        },
        body: JSON.stringify({ jobId }),
        signal: AbortSignal.timeout(10000),
      }).catch(() => {});
      const runtime = (globalThis as any).EdgeRuntime;
      if (runtime?.waitUntil) runtime.waitUntil(sent); // Keeps the Edge Function alive after the response.
    } catch {
      /* Queueing succeeds even if notification fails. */
    }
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
  async function rate(
    peer: string,
    claimed: string | null,
    username: string,
    registration = false,
  ) {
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

  return {
    rate,
    session,
    authenticate,
    capacity,
    dispatch,
    allow,
  };
}
