// Routes under /admin/: only for the admin account.
import { type Database, type Account } from "./database.ts";
import { digest, token } from "./secrets.ts";
import { fail, json, uuid } from "./http.ts";

export async function handleAdminRoutes({
  path,
  a,
  req,
  db,
}: {
  path: string;
  a: Account;
  req: Request;
  db: Database;
}): Promise<Response | null> {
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
            creditUsd: Number(
              await db.rpc("book_credit_balance", { p_account: x.id }),
            ),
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
        return fail(
          400,
          "Enter a non-zero amount up to 1,000 USD with at most 4 decimals.",
        );
      const [target] = await db.read(
        "book_reader_accounts",
        { id: credit[1] },
        "id",
      );
      if (!target) return fail(404, "Account not found.");
      const balance = await db.rpc<number | string | null>(
        "book_credit_adjust",
        { p_account: credit[1], p_amount: amount },
      );
      if (balance == null)
        return fail(400, "Audio credit cannot go below zero.");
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
  return null;
}
