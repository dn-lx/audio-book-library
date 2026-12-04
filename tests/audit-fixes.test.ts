import { test } from "node:test";
import assert from "node:assert/strict";
import { narrationFailureMessage, sourceWords, syncConflictMessage, ReaderSync, ReaderApiError, type SyncSnapshot } from "../packages/core/src/reader-account";
import { addressKey, createReaderApi } from "../server/reader-api";
import { fixtureDatabase, ids, testPassword } from "./fixtures/reader-database";

test("narration failures never expose worker internals to readers", () => {
  assert.equal(
    narrationFailureMessage("Library libcublas.so.12 is not found or cannot be loaded"),
    "Audio generation failed. Please try again.",
  );
  assert.equal(narrationFailureMessage(null), "Audio generation failed. Please try again.");
  const known = "The audio generator stopped responding. Please try again.";
  assert.equal(narrationFailureMessage(known), known);
});

const url = "https://reader.test/api/reader";
async function server() {
  const db = await fixtureDatabase(), handle = createReaderApi(db, "test-pepper");
  const call = (path: string, method: string, body?: unknown, extra: { peer?: string; visitor?: string; session?: string } = {}) =>
    handle(new Request(url + path, {
      method,
      headers: {
        "X-Reader-Account": ids.alice,
        ...(extra.visitor ? { "X-Reader-Client-IP": extra.visitor } : {}),
        ...(extra.session ? { Authorization: `Bearer ${extra.session}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }), extra.peer ?? "198.51.100.1");
  const login = (username: string, password: string, extra = {}) => call("/login", "POST", { username, password }, extra);
  return { db, call, login };
}

test("one address cannot block sign-in for other visitors or lock their username", async () => {
  const { login } = await server();
  for (let i = 0; i < 1100; i++) await login(`nobody${i % 100}`, "wrong password", { peer: "203.0.113.9" });
  for (let i = 0; i < 20; i++) await login("alice", "wrong password", { peer: "203.0.113.9" });
  assert.equal((await login("alice", testPassword, { peer: "198.51.100.2" })).status, 200);
});

test("visitors behind the website proxy are limited one by one", async () => {
  const { login } = await server();
  for (let i = 0; i < 61; i++) await login(`nobody${i}`, "wrong password", { visitor: "203.0.113.9" });
  assert.equal((await login("alice", testPassword, { visitor: "203.0.113.9" })).status, 429);
  assert.equal((await login("alice", testPassword, { visitor: "203.0.113.10" })).status, 200);
});

test("one IPv6 network counts as one visitor", () => {
  assert.equal(addressKey("203.0.113.9"), "203.0.113.9");
  assert.equal(addressKey("2001:db8:1:2::1"), addressKey("2001:0db8:0001:0002:ffff:ffff:ffff:ffff"));
  assert.notEqual(addressKey("2001:db8:1:2::1"), addressKey("2001:db8:1:3::1"));
});

test("an account's saved items are capped but can still be deleted", async () => {
  const { call, login, db } = await server();
  const session = (await (await login("alice", testPassword)).json()).token as string;
  const note = { bookId: "demo", page: 1, chapter: 0, time: 0, body: "x".repeat(9000) };
  const put = (key: string, value: unknown, revision = 0) => call("/state", "PUT", { key, value, revision }, { session });
  assert.equal((await put("note.first", note)).status, 200);
  const stored = db.table("book_reader_state")[0];
  for (let i = 0; i < 2999; i++) db.table("book_reader_state").push({ ...stored, key: `note.fill${i}`, value: null });
  const full = await put("note.over", note);
  assert.equal(full.status, 413);
  assert.match((await full.json()).error, /full/);
  assert.equal((await put("note.first", null, 1)).status, 200);
});

test("audio length is counted in words across chapters", () => {
  assert.equal(sourceWords({ chapters: [{ text: " one  two\nthree " }, { text: "" }] }), 3);
});

function device(cloud: Map<string, { value: any; revision: number }>) {
  const applied: any[] = [];
  const api: any = async (_path: string, method?: string, body?: any) => {
    if (method !== "PUT") return { items: [...cloud].map(([key, item]) => ({ key, ...item })) };
    if (body.revision !== (cloud.get(body.key)?.revision ?? 0)) throw new ReaderApiError("Changed elsewhere.", 409);
    cloud.set(body.key, { value: body.value, revision: body.revision + 1 });
    return { revision: body.revision + 1 };
  };
  let snapshot: SyncSnapshot = { pending: {}, revisions: {} };
  const sync = new ReaderSync(api, (s) => { snapshot = structuredClone(s); });
  sync.watch((items) => { applied.push(...items); });
  return { sync, applied, pending: () => Object.keys(snapshot.pending) };
}

test("the newer reading place wins without asking", async () => {
  const cloud = new Map([["progress.demo", { value: { page: 9, updated: 200 }, revision: 1 }]]);
  const older = device(cloud);
  older.sync.change("progress.demo", { page: 2, updated: 100 });
  await older.sync.flush();
  assert.equal(older.applied[0].value.page, 9);
  assert.deepEqual(older.pending(), []);
  const newer = device(cloud);
  newer.sync.change("progress.demo", { page: 12, updated: 300 });
  await newer.sync.flush();
  assert.equal(cloud.get("progress.demo")!.value.page, 12);
  assert.deepEqual(newer.pending(), []);
});

test("a note changed on both devices waits for a choice and does not block the rest", async () => {
  const cloud = new Map([["note.a", { value: { body: "theirs" }, revision: 1 }]]);
  const mine = device(cloud);
  mine.sync.change("note.a", { body: "mine" });
  mine.sync.change("note.b", { body: "unrelated" });
  await mine.sync.flush();
  assert.equal(mine.sync.conflicts, true);
  assert.equal(mine.sync.error, syncConflictMessage);
  assert.deepEqual(mine.pending(), ["note.a"]);
  await mine.sync.takeCloudChanges();
  assert.equal(mine.applied.at(-1).value.body, "theirs");
  assert.deepEqual(mine.pending(), []);
  assert.equal(mine.sync.conflicts, false);
});
