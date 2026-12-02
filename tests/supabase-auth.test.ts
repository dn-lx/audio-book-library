import { test } from "node:test";
import assert from "node:assert/strict";
import { createReaderApi } from "../server/reader-api";
import { proxyReader } from "../server/web-boundary";
import { fixtureDatabase } from "./fixtures/reader-database";

test("Supabase identities create and reuse an account and issue revocable reader sessions", async () => {
  const db = await fixtureDatabase();
  const user = { id: "12345678-1234-1234-1234-123456789abc", email: "test@example.com", user_metadata: { full_name: "Test Reader" } };
  const api = createReaderApi(db, "pepper", { supabaseUrl: "https://example.supabase.co", supabaseAnonKey: "public", verifySupabaseUser: async token => token === "valid" ? user : null });
  const call = (path: string, method = "GET", body?: unknown, token?: string) => api(new Request(`https://test/api/reader${path}`, { method, headers: token ? { Authorization: `Bearer ${token}` } : {}, body: body && JSON.stringify(body) }));
  assert.deepEqual(await (await call("/auth/config")).json(), { supabaseUrl: "https://example.supabase.co", supabaseAnonKey: "public", googleEnabled: true });
  assert.equal((await call("/auth/supabase", "POST", { accessToken: "bad" })).status, 401);
  const first = await (await call("/auth/supabase", "POST", { accessToken: "valid" })).json();
  assert.match(first.account.username, /^[a-z0-9][a-z0-9_.-]{2,39}$/);
  assert.equal(first.account.role, "reader");
  assert.equal((await call("/me", "GET", undefined, first.token)).status, 200);
  const second = await (await call("/auth/supabase", "POST", { accessToken: "valid" })).json();
  assert.equal(second.account.id, first.account.id);
  assert.notEqual(second.token, first.token);
  assert.equal(db.table("book_reader_accounts").filter(x => x.supabase_user_id === user.id).length, 1);
  db.table("book_reader_accounts").find(x => x.id === first.account.id)!.active = false;
  assert.equal((await call("/auth/supabase", "POST", { accessToken: "valid" })).status, 401);
});
test("proxy stores the reader token in an HttpOnly cookie", async () => {
  const token = "a".repeat(64);
  const response = await proxyReader(new Request("https://test/api/reader/auth/supabase", { method: "POST", headers: { origin: "https://test" }, body: "{}" }), "127.0.0.1", async () => new Response(JSON.stringify({ token, account: {}, expiresAt: "later" }), { headers: { "content-type": "application/json" } }));
  assert.match(response.headers.get("set-cookie")!, /HttpOnly/);
  assert.equal((await response.json()).token, undefined);
});
