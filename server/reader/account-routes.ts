// Routes for the signed-in reader: profile, sign-out and synced reading state.
import {
  type Database,
  type Account,
  clean,
  DatabaseFailure,
} from "./database.ts";
import { fail, json, text } from "./http.ts";

export async function handleAccountRoutes({
  path,
  req,
  a,
  expiresAt,
  db,
  hash,
  allow,
}: {
  path: string;
  req: Request;
  a: Account;
  expiresAt: string;
  db: Database;
  hash: string;
  allow: (scope: string, limit: number) => Promise<boolean>;
}): Promise<Response | null> {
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
      const integer = (n: unknown) => Number.isSafeInteger(n) && Number(n) >= 0;
      if (
        v.quote !== undefined &&
        (typeof v.quote !== "string" || v.quote.length > 2000)
      )
        return fail(400, "A quotation must be text up to 2,000 characters.");
      if (v.kind !== undefined && !["note", "highlight"].includes(v.kind))
        return fail(400, "Invalid note type.");
      for (const field of ["segment", "offset", "endSegment", "endOffset"])
        if (v[field] !== undefined && !integer(v[field]))
          return fail(400, "Invalid text selection.");
      if (
        v.endSegment !== undefined &&
        v.segment !== undefined &&
        (v.endSegment < v.segment ||
          (v.endSegment === v.segment && (v.endOffset ?? 0) < (v.offset ?? 0)))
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
      return fail(
        429,
        "Syncing is paused for a few minutes. Your changes are kept on this device.",
      );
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
  return null;
}
