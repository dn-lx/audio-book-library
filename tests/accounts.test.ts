import { test } from "node:test";
import assert from "node:assert/strict";
import { passwordHash, passwordMatches, digest, token } from "../server/reader-api";
import { proxyReader, authorizeMedia, COOKIE } from "../server/web-boundary";
import { ids, testPassword } from "./fixtures/reader-database";
import { base, setup } from "./accounts-helpers";

test("passwords have independent salts and reject wrong or malformed hashes", async () => {
  const a = await passwordHash(testPassword),
    b = await passwordHash(testPassword);
  assert.notEqual(a, b);
  assert(await passwordMatches(testPassword, a));
  assert(!(await passwordMatches("incorrect", a)));
  assert(!(await passwordMatches(testPassword, "plain-text")));
});

test("custom sessions enforce ownership, account binding, expiry and logout", async () => {
  const { call, db, login } = await setup(),
    a = await login(),
    b = await login("bob");
  const value = {
    id: "one",
    bookId: "demo",
    chapter: 0,
    page: 1,
    time: 2,
    body: "Private thought",
  };
  assert.equal(
    (await call("/state", "PUT", { key: "note.one", value, revision: 0 }, a))
      .status,
    200,
  );
  assert.equal(
    (await call("/state", "GET", undefined, b, ids.bob)).status,
    200,
  );
  assert.deepEqual(
    (await (await call("/state", "GET", undefined, b, ids.bob)).json()).items,
    [],
  );
  assert.equal(
    (
      await call(
        "/state",
        "PUT",
        { key: "note.one", value, revision: 0 },
        b,
        ids.alice,
      )
    ).status,
    403,
  );
  assert.equal(
    (await call("/admin/accounts", "GET", undefined, a)).status,
    403,
  );
  assert.equal((await call("/state", "GET")).status, 401);
  assert.equal((await call("/logout", "POST", {}, a)).status, 200);
  assert.equal((await call("/me", "GET", undefined, a)).status, 401);
  db.table("book_reader_sessions").find((x) => x.token_hash !== a)!.expires_at =
    "2000-01-01T00:00:00Z";
  assert.equal((await call("/me", "GET", undefined, b)).status, 401);
  assert(!JSON.stringify(db.tables).includes(a));
  assert(!JSON.stringify(db.tables).includes(testPassword));
});

test("pausing access invalidates old sessions even after restoring access", async () => {
  const { call, login } = await setup(),
    a = await login(),
    admin = await login("admin");
  assert.equal(
    (
      await call(
        "/admin/accounts/" + ids.alice,
        "PATCH",
        { active: false },
        admin,
        ids.admin,
      )
    ).status,
    200,
  );
  assert.equal((await call("/me", "GET", undefined, a)).status, 401);
  assert.equal(
    (
      await call(
        "/admin/accounts/" + ids.alice,
        "PATCH",
        { active: true },
        admin,
        ids.admin,
      )
    ).status,
    200,
  );
  assert.equal((await call("/me", "GET", undefined, a)).status, 401);
});

test("a stale login cannot create a session across an access revocation", async () => {
  const { db, login, call } = await setup(),
    admin = await login("admin");
  const [before] = await db.read<any>("book_reader_accounts", {
    id: ids.alice,
  });
  await call(
    "/admin/accounts/" + ids.alice,
    "PATCH",
    { active: false },
    admin,
    ids.admin,
  );
  await call(
    "/admin/accounts/" + ids.alice,
    "PATCH",
    { active: true },
    admin,
    ids.admin,
  );
  assert.equal(
    await db.rpc("book_reader_issue_session", {
      p_account: ids.alice,
      p_version: before.session_version,
      p_hash: await digest(token()),
      p_expires: new Date(Date.now() + 10000).toISOString(),
    }),
    false,
  );
});

test("invites are single use, duplicate usernames preserve them, and details stay generic", async () => {
  const { call, login } = await setup(),
    admin = await login("admin");
  const { invite } = await (
    await call("/admin/invites", "POST", {}, admin, ids.admin)
  ).json();
  const data = {
    invite,
    username: "alice",
    displayName: "New Reader",
    password: testPassword,
  };
  assert.equal((await call("/activate", "POST", data)).status, 400);
  data.username = "charlie";
  assert.equal((await call("/activate", "POST", data)).status, 200);
  data.username = "another";
  assert.equal((await call("/activate", "POST", data)).status, 400);
});

test("bad input and repeated login attempts are denied", async () => {
  const { call, login } = await setup(),
    a = await login();
  assert.equal((await call("/login", "POST", null)).status, 400);
  assert.equal((await call("/state", "PUT", null, a)).status, 400);
  assert.equal(
    (
      await call(
        "/state",
        "PUT",
        { key: "note.x", revision: 0, value: { body: "No position" } },
        a,
      )
    ).status,
    400,
  );
  let last = 0;
  for (let i = 0; i < 11; i++)
    last = (
      await call("/login", "POST", {
        username: "unknown",
        password: testPassword,
      })
    ).status;
  assert.equal(last, 429);
});

test("state updates use compare-and-swap and deletion tombstones", async () => {
  const { call, login } = await setup(),
    a = await login(),
    value = { bookId: "demo", page: 1, chapter: 0, time: 0, body: "First" };
  const put = (revision: number, v: any = value) =>
    call("/state", "PUT", { key: "note.x", value: v, revision }, a);
  assert.equal((await put(0)).status, 200);
  assert.equal((await put(0)).status, 409);
  assert.equal((await put(1, null)).status, 200);
  assert.equal((await put(1)).status, 409);
  assert.equal(
    (await (await call("/state", "GET", undefined, a)).json()).items[0].value,
    null,
  );
});

test("web boundary rejects CSRF, hides bearer tokens and denies anonymous media", async () => {
  let called = 0;
  const send: typeof fetch = async () => {
    called++;
    return new Response(
      JSON.stringify({
        token: "a".repeat(64),
        account: { id: ids.alice },
        expiresAt: new Date(Date.now() + 10000).toISOString(),
      }),
    );
  };
  const r = await proxyReader(
    new Request(base + "/login", {
      method: "POST",
      headers: { Origin: "https://evil.test" },
      body: "{}",
    }),
    "local",
    send,
  );
  assert.equal(r.status, 403);
  assert.equal(called, 0);
  const ok = await proxyReader(
    new Request(base + "/login", {
      method: "POST",
      headers: { Origin: "https://reader.test" },
      body: "{}",
    }),
    "local",
    send,
  );
  assert(!("token" in (await ok.json())));
  assert.match(
    ok.headers.get("set-cookie")!,
    /HttpOnly; Secure; SameSite=Strict/,
  );
  assert.equal(
    await authorizeMedia(
      new Request("https://reader.test/books/demo/book.pdf"),
      send,
    ),
    false,
  );
  assert.equal(
    await authorizeMedia(
      new Request("https://reader.test/books/demo/book.pdf", {
        headers: { cookie: `${COOKIE}=${"a".repeat(64)}` },
      }),
      send,
    ),
    true,
  );
});
