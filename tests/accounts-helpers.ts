// Shared setup for these tests.
import assert from "node:assert/strict";
import { createReaderApi, token } from "../server/reader-api";
import { fixtureDatabase, ids, testPassword } from "./fixtures/reader-database";

export const base = "https://reader.test/api/reader";
export async function setup() {
  const db = await fixtureDatabase(),
    handle = createReaderApi(db, "test-pepper");
  const call = async (
    path: string,
    method = "GET",
    body?: unknown,
    session?: string,
    id = ids.alice,
  ) =>
    handle(
      new Request(base + path, {
        method,
        headers: {
          ...(session ? { Authorization: `Bearer ${session}` } : {}),
          "X-Reader-Account": id,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      "127.0.0.1",
    );
  const login = async (name = "alice") => {
    const r = await call("/login", "POST", {
      username: name,
      password: testPassword,
    });
    assert.equal(r.status, 200);
    return (await r.json()).token as string;
  };
  return { db, handle, call, login };
}
