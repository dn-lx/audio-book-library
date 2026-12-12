import { test } from "node:test";
import assert from "node:assert/strict";
import { token } from "../server/reader-api";
import { proxyReader, COOKIE } from "../server/web-boundary";
import {
  ReaderSync,
  ReaderApiError,
  type SyncSnapshot,
} from "../packages/core/src/reader-account";
import { testPassword } from "./fixtures/reader-database";
import { base, setup } from "./accounts-helpers";

test("outbox keeps its original revision after reload and lets unrelated changes sync", async () => {
  let snapshot: SyncSnapshot = { pending: {}, revisions: {} },
    writes: string[] = [];
  const api: any = async (path: string, method: string, body: any) => {
    if (path === "/state" && !method)
      return {
        items: [{ key: "note.a", value: { body: "Remote" }, revision: 2 }],
      };
    writes.push(body.key);
    if (body.key === "note.a" && body.revision !== 2)
      throw new ReaderApiError("Conflict", 409);
    return { revision: 3 };
  };
  const first = new ReaderSync(api, (s) => {
    snapshot = structuredClone(s);
  });
  await first.start(() => {});
  first.change("note.a", { body: "Local" });
  snapshot.revisions["note.a"] = 1;
  snapshot.pending["note.a"].revision = 1;
  const resumed = new ReaderSync(
    api,
    (s) => {
      snapshot = structuredClone(s);
    },
    snapshot,
  );
  resumed.change("note.b", { body: "Independent" });
  await resumed.start(() => {});
  assert.equal(snapshot.pending["note.a"].revision, 1);
  assert(!snapshot.pending["note.b"]);
  assert(resumed.conflicts);
  await resumed.keepLocalChanges();
  assert.deepEqual(snapshot.pending, {});
  assert(writes.includes("note.b"));
});

test("HTTP rejection status survives a non-JSON body and late rejections cannot clear a new cookie", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      new Response("Unauthorized", { status: 401 });
    const { readerClient, ReaderApiError } = await import(
      "../packages/core/src/reader-account"
    );
    await assert.rejects(
      readerClient("https://reader.test")("/me"),
      (e) => e instanceof ReaderApiError && e.status === 401,
    );
  } finally {
    globalThis.fetch = original;
  }
  for (const path of ["/me", "/state", "/logout"]) {
    const response = await proxyReader(
      new Request(base + path, {
        method: path === "/logout" ? "POST" : "GET",
        headers: {
          Origin: "https://reader.test",
          cookie: `${COOKIE}=${"b".repeat(64)}`,
        },
        body: path === "/logout" ? "{}" : undefined,
      }),
      "local",
      async () => new Response('{"error":"Please sign in"}', { status: 401 }),
    );
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("set-cookie"), null);
  }
});

test("optional reading and quotation metadata reject malformed synced values and accept old notes", async () => {
  const { call, login } = await setup(),
    token = await login();
  const value = {
    bookId: "demo",
    page: 1,
    chapter: 0,
    time: 0,
    body: "A thought",
  };
  for (const extra of [
    { quote: { x: 1 } },
    { quote: "a".repeat(2001) },
    { kind: "script" },
    { segment: -1 },
    { offset: 1.5 },
    { segment: 2, endSegment: 1 },
    { segment: 1, offset: 8, endSegment: 1, endOffset: 3 },
    { reading: { chapter: 0, segment: "0", offset: 0 } },
  ])
    assert.equal(
      (
        await call(
          "/state",
          "PUT",
          { key: "note.bad", revision: 0, value: { ...value, ...extra } },
          token,
        )
      ).status,
      400,
    );
  assert.equal(
    (
      await call(
        "/state",
        "PUT",
        { key: "note.legacy", revision: 0, value },
        token,
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await call(
        "/state",
        "PUT",
        {
          key: "note.quote",
          revision: 0,
          value: {
            ...value,
            quote: "A sentence",
            kind: "highlight",
            segment: 0,
            offset: 0,
            endSegment: 0,
            endOffset: 10,
          },
        },
        token,
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await call(
        "/state",
        "PUT",
        {
          key: "progress.demo",
          revision: 0,
          value: {
            bookId: "demo",
            page: 1,
            chapter: 0,
            time: 2,
            reading: { chapter: 1, segment: 0, offset: 15 },
          },
        },
        token,
      )
    ).status,
    200,
  );
});

test("email identifiers register as readers, normalize at login, and cannot self-promote", async () => {
  const { call, db } = await setup();
  const response = await call("/register", "POST", {
    username: "  Reader+one@Example.com  ",
    password: testPassword,
    displayName: "A reader",
    role: "admin",
    active: true,
  });
  assert.equal(response.status, 200);
  const session = await response.json();
  assert.equal(session.account.username, "reader+one@example.com");
  assert.equal(session.account.role, "reader");
  assert.equal(
    (await call("/admin/accounts", "GET", undefined, session.token)).status,
    403,
  );
  assert.equal(
    (
      await call("/login", "POST", {
        username: "READER+ONE@EXAMPLE.COM",
        password: testPassword,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await call("/register", "POST", {
        username: "reader+one@example.com",
        password: testPassword,
        displayName: "Duplicate",
      })
    ).status,
    409,
  );
  const account = db
    .table("book_reader_accounts")
    .find((a) => a.id === session.account.id)!;
  assert(!account.password_hash.includes(testPassword));
  assert.equal((await call("/state")).status, 401);
});

test("account creation gives specific validation and rate-limits rotating identities", async () => {
  const { call, db } = await setup();
  for (const [username, password, displayName, match] of [
    ["bad@", testPassword, "Reader", /email address/],
    ["valid@example.com", "short", "Reader", /12–256/],
    ["valid@example.com", testPassword, "", /your name/],
  ]) {
    const response = await call("/register", "POST", {
      username,
      password,
      displayName,
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, match as RegExp);
  }
  let response: Response;
  for (let i = 0; i < 6; i++)
    response = await call("/register", "POST", {
      username: `new${i}@example.com`,
      password: "short",
      displayName: "Reader",
    });
  assert.equal(response!.status, 429);
  assert.equal(db.table("book_reader_accounts").length, 3);
});
