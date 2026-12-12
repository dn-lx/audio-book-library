// The existing reader API regression suite lives in accounts.test.ts.
import "./accounts.test";
import "./accounts-books.test";
import "./accounts-sync.test";
import { test } from "node:test";
import assert from "node:assert/strict";
import { proxyReader, READER_API } from "../server/web-boundary";

test("the web boundary forwards the voice catalog and credit routes only", async () => {
  const sent: string[] = [];
  const send = (async (url: string | URL | Request) => {
    sent.push(String(url));
    return new Response("{}");
  }) as typeof fetch;
  const id = "22222222-2222-4222-8222-222222222222";
  const request = (route: string, method = "GET") =>
    proxyReader(
      new Request("https://reader.test/api/reader" + route, {
        method,
        headers: { Origin: "https://reader.test" },
        ...(method === "GET" ? {} : { body: JSON.stringify({ amountUsd: 1 }) }),
      }),
      "local",
      send,
    );
  assert.equal((await request("/narration/engines")).status, 200);
  assert.equal((await request(`/admin/accounts/${id}/credit`, "POST")).status, 200);
  assert.deepEqual(sent, [READER_API + "/narration/engines", READER_API + `/admin/accounts/${id}/credit`]);
  for (const route of ["/narration/engines/qwen", "/narration", `/admin/accounts/${id}/debit`, "/admin/accounts/credit"])
    assert.equal((await request(route, "POST")).status, 404, route);
  assert.equal(sent.length, 2);
});
