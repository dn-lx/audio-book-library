// Routes that work before sign-in: auth settings, Google sign-in, register and log in.
import {
  normalizeReaderUsername,
  readerDetailsError,
} from "../../packages/core/src/account-details.ts";
import { type Database, type Account, DatabaseFailure } from "./database.ts";
import {
  digest,
  token,
  passwordHash,
  passwordMatches,
  dummy,
} from "./secrets.ts";
import { fail, json, forwarded, uuid, text } from "./http.ts";
import { type SupabaseUser } from "./auth-config.ts";
import type { ReaderAuthConfig } from "./auth-config.ts";

export async function handleSignInRoutes({
  path,
  req,
  config,
  rate,
  ip,
  db,
  session,
}: {
  path: string;
  req: Request;
  config: ReaderAuthConfig;
  rate: (
    peer: string,
    claimed: string | null,
    username: string,
    registration?: boolean,
  ) => Promise<void>;
  ip: string;
  db: Database;
  session: (a: Account) => Promise<Response>;
}): Promise<Response | null> {
  if (path === "/auth/config" && req.method === "GET")
    return json({
      supabaseUrl: config.supabaseUrl || "",
      supabaseAnonKey: config.supabaseAnonKey || "",
      googleEnabled: Boolean(config.supabaseUrl && config.supabaseAnonKey),
    });
  if (path === "/auth/supabase" && req.method === "POST") {
    const raw = await req.text();
    if (raw.length > 16384) return fail(413, "Request is too large.");
    const body = JSON.parse(raw);
    if (
      !body ||
      typeof body.accessToken !== "string" ||
      !body.accessToken ||
      body.accessToken.length > 12000
    )
      return fail(400, "Invalid request.");
    await rate(ip, forwarded(req), await digest(body.accessToken));
    let user: SupabaseUser | null = null;
    if (config.verifySupabaseUser)
      user = await config.verifySupabaseUser(body.accessToken);
    else if (
      config.supabaseUrl &&
      (config.serviceRoleKey || config.supabaseAnonKey)
    ) {
      const response = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
        headers: {
          Authorization: `Bearer ${body.accessToken}`,
          apikey: (config.serviceRoleKey || config.supabaseAnonKey)!,
        },
        signal: AbortSignal.timeout(12000),
      });
      if (response.ok) user = await response.json();
    }
    if (!user || typeof user.id !== "string" || !uuid(user.id))
      return fail(401, "Please sign in again.");
    let [account] = await db.read<Account>("book_reader_accounts", {
      supabase_user_id: user.id,
    });
    if (!account) {
      const displayName = [
        user.user_metadata?.full_name,
        user.user_metadata?.name,
        user.email,
        "Reader",
      ]
        .find((x) => typeof x === "string" && x.trim())!
        .trim()
        .slice(0, 80);
      const base =
        (user.email?.split("@")[0] || displayName)
          .toLowerCase()
          .replace(/[^a-z0-9_.-]/g, "")
          .replace(/^[^a-z0-9]+/, "")
          .slice(0, 24) || "reader";
      for (let attempt = 0; attempt < 5 && !account; attempt++) {
        const username = `${base.padEnd(3, "0")}-${token().slice(0, 10)}`;
        const candidate: Account & {
          supabase_user_id: string;
          email: string | null;
        } = {
          id: crypto.randomUUID(),
          username,
          display_name: displayName,
          role: "reader",
          active: true,
          session_version: 0,
          password_hash: null,
          supabase_user_id: user.id,
          email:
            typeof user.email === "string" ? user.email.slice(0, 254) : null,
        };
        try {
          await db.insert("book_reader_accounts", candidate);
          account = candidate;
        } catch (e) {
          if (!(e instanceof DatabaseFailure) || e.code !== "23505") throw e;
          [account] = await db.read<Account>("book_reader_accounts", {
            supabase_user_id: user.id,
          });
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
    const name = path === "/login" ? undefined : text(b.displayName, 80).trim();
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
        return fail(400, "This invitation or username could not be accepted.");
      }
      if (!id)
        return fail(400, "This invitation or username could not be accepted.");
      const [a] = await db.read<Account>("book_reader_accounts", { id });
      return session(a);
    }
    const [a] = await db.read<Account>("book_reader_accounts", {
      username,
    });
    const matches = await passwordMatches(password, a?.password_hash || dummy);
    if (!a?.active || !matches)
      return fail(401, "The username or password could not be accepted.");
    return session(a);
  }
  return null;
}
