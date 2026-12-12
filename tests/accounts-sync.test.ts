import { test } from "node:test";
import assert from "node:assert/strict";
import { digest, token } from "../server/reader-api";
import { authorizeMedia } from "../server/web-boundary";
import { ReaderSync, type SyncSnapshot } from "../packages/core/src/reader-account";
import { testPassword } from "./fixtures/reader-database";
import { setup } from "./accounts-helpers";

test("email owner invitation remains atomic and can sign in after activation", async () => {
  const { call, db } = await setup(),
    invite = token();
  await db.insert("book_reader_invites", {
    token_hash: await digest(invite),
    role: "admin",
    expires_at: new Date(Date.now() + 60000).toISOString(),
  });
  const response = await call("/activate", "POST", {
    username: "owner@example.com",
    password: testPassword,
    displayName: "Owner",
    invite,
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).account.role, "admin");
  assert.equal(
    (
      await call("/activate", "POST", {
        username: "other@example.com",
        password: testPassword,
        displayName: "Other",
        invite,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call("/login", "POST", {
        username: "owner@example.com",
        password: testPassword,
      })
    ).status,
    200,
  );
});

test("guest media allowlist is exact and read-only; personal API remains protected", async () => {
  const allow = ["/library.json", "/books/demo/book.pdf"];
  const send = async () => {
    throw Error("Guest paths must not call account service");
  };
  for (const path of allow)
    assert(
      await authorizeMedia(
        new Request("https://reader.test" + path),
        send,
        allow,
      ),
    );
  for (const path of [
    "/books/private/book.pdf",
    "/books/demo/%62ook.pdf",
    "/books/demo/book.pdf/",
    "/api/reader/state",
  ])
    assert.equal(
      await authorizeMedia(
        new Request("https://reader.test" + path),
        send,
        allow,
      ),
      false,
    );
  assert.equal(
    await authorizeMedia(
      new Request("https://reader.test/library.json", { method: "POST" }),
      send,
      allow,
    ),
    false,
  );
});

test("in-flight outbox flush drains later edits with the acknowledged revision", async () => {
  let release!: () => void, started!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  const entered = new Promise<void>((r) => {
    started = r;
  });
  const writes: any[] = [];
  let snapshot: SyncSnapshot = { pending: {}, revisions: {} };
  const api: any = async (_path: string, _method: string, body: any) => {
    writes.push(structuredClone(body));
    if (writes.length === 1) {
      started();
      await gate;
    }
    return { revision: body.revision + 1 };
  };
  const sync = new ReaderSync(api, (s) => {
    snapshot = structuredClone(s);
  });
  sync.change("note.a", { body: "First" });
  const first = sync.flush();
  await entered;
  sync.change("note.a", { body: "Edited while sending" });
  sync.change("note.b", { body: "Added while sending" });
  const again = sync.flush();
  release();
  await Promise.all([first, again]);
  assert.deepEqual(
    writes.map((w) => [w.key, w.value.body, w.revision]),
    [
      ["note.a", "First", 0],
      ["note.a", "Edited while sending", 1],
      ["note.b", "Added while sending", 0],
    ],
  );
  assert.deepEqual(snapshot.pending, {});
});

test("closing an in-flight outbox retains later edits without sending after account exit", async () => {
  let release!: () => void, started!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  const entered = new Promise<void>((r) => {
    started = r;
  });
  let calls = 0,
    snapshot: SyncSnapshot = { pending: {}, revisions: {} };
  const api: any = async () => {
    calls++;
    started();
    await gate;
    return { revision: 1 };
  };
  const sync = new ReaderSync(api, (s) => {
    snapshot = structuredClone(s);
  });
  sync.change("note.a", { body: "First" });
  const pending = sync.flush();
  await entered;
  sync.change("note.a", { body: "Retained" });
  sync.close();
  release();
  await pending;
  assert.equal(calls, 1);
  assert.equal(snapshot.pending["note.a"].value?.body, "Retained");
});
