import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReaderApi, digest, type ReaderAuthConfig } from '../server/reader-api';
import { fixtureDatabase, ids, type MemoryDatabase } from './fixtures/reader-database';
import { parseMarkdownToSource } from '../packages/core/src/source-package';

const tokens = { alice: 'a'.repeat(64), bob: 'b'.repeat(64), admin: 'c'.repeat(64) };
const source = (body = 'Hello.') => parseMarkdownToSource(`# Title\n\n## Chapter\n${body}`);
const input = { bookId: 'book', source: source(), engine: 'qwen' };
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const minutes = 60000;

async function setup(config: ReaderAuthConfig = {}) {
  const db = await fixtureDatabase();
  for (const [name, token] of Object.entries(tokens)) await db.insert('book_reader_sessions', { account_id: ids[name as keyof typeof ids], token_hash: await digest(token), expires_at: new Date(Date.now() + 60000).toISOString(), session_version: 0 });
  // Alice signed in through verified email; Bob is a legacy username account.
  await db.update('book_reader_accounts', { id: ids.alice }, { supabase_user_id: '44444444-4444-4444-8444-444444444444', email: 'alice@example.test' });
  const api = createReaderApi(db, 'pepper', { workerSecret: 'worker-secret', storageSignUpload: async p => `https://storage.test/upload/${p}`, storageSignDownload: async p => `https://storage.test/download/${p}`, ...config });
  const call = (path: string, method = 'GET', token?: string, body?: unknown) => api(new Request(`https://test/book-reader-api${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }));
  return { db, call };
}
function addJob(db: MemoryDatabase, accountId: string, status: string, createdAgo: number, updatedAgo = createdAgo, engine = 'qwen') {
  const id = crypto.randomUUID();
  db.table('book_narration_jobs').push({ id, account_id: accountId, book_id: 'old', title: 'Old', author: '', engine, voice_preset: null, source_json: source(), status, progress_pct: 0, current_chapter: '', result_zip_path: null, worker_kind: null, error: null, created_at: ago(createdAgo), updated_at: ago(updatedAgo) });
  return id;
}
async function addReaders(db: MemoryDatabase, count: number, status: string, updatedAgo: number) {
  for (let i = 0; i < count; i++) {
    const id = crypto.randomUUID();
    await db.insert('book_reader_accounts', { id, username: `reader-${i}`, display_name: 'Reader', role: 'reader', active: true, password_hash: null, session_version: 0, supabase_user_id: crypto.randomUUID(), email: `reader${i}@example.test` });
    addJob(db, id, status, updatedAgo + minutes, updatedAgo);
  }
}

test('narration jobs enforce ownership and worker authentication through the bundle lifecycle', async () => {
  const { call } = await setup();
  const { alice, bob } = tokens;
  assert.equal((await call('/jobs', 'POST', alice, { ...input, engine: 'bad' })).status, 400);
  const created = await call('/jobs', 'POST', alice, input);
  assert.equal(created.status, 200);
  const { job } = await created.json();
  assert.equal(job.status, 'queued');
  assert.equal(job.engine, 'qwen');
  assert.deepEqual((await (await call('/jobs', 'GET', alice)).json()).jobs.map((j: { id: string }) => j.id), [job.id]);
  assert.deepEqual((await (await call('/jobs', 'GET', bob)).json()).jobs, []);
  assert.equal((await call(`/jobs/${job.id}/bundle`, 'GET', bob)).status, 404);
  assert.equal((await call(`/jobs/${job.id}/bundle`, 'GET', alice)).status, 404);
  assert.equal((await call('/worker/claim', 'POST', undefined, {})).status, 401);
  assert.equal((await call('/worker/claim', 'POST', 'wrong', {})).status, 401);
  const claim = await (await call('/worker/claim', 'POST', 'worker-secret', {})).json();
  assert.equal(claim.job.id, job.id);
  assert.equal(claim.job.status, 'synthesizing');
  assert.equal(claim.source.title, 'Title');
  assert.equal(claim.uploadUrl, `https://storage.test/upload/${job.id}.zip`);
  assert.equal((await (await call('/worker/claim', 'POST', 'worker-secret', {})).json()).job, null);
  assert.equal((await call(`/worker/jobs/${job.id}`, 'PATCH', 'wrong', { status: 'ready' })).status, 401);
  assert.equal((await call(`/worker/jobs/${job.id}`, 'PATCH', 'worker-secret', { resultZipPath: '../other.zip' })).status, 400);
  assert.equal((await call(`/worker/jobs/${job.id}`, 'PATCH', 'worker-secret', { status: 'ready', progressPct: 100, resultZipPath: `${job.id}.zip` })).status, 200);
  assert.equal((await call(`/jobs/${job.id}/bundle`, 'GET', bob)).status, 404);
  assert.equal((await (await call(`/jobs/${job.id}/bundle`, 'GET', alice)).json()).url, `https://storage.test/download/${job.id}.zip`);
});

test('only the qwen engine is accepted while older jobs stay listed', async () => {
  const { db, call } = await setup();
  for (const engine of ['chatterbox', 'kokoro']) {
    const response = await call('/jobs', 'POST', tokens.alice, { ...input, engine });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, 'Invalid job.');
  }
  const old = addJob(db, ids.alice, 'ready', 48 * 60 * minutes, 48 * 60 * minutes, 'kokoro');
  const listed = await (await call('/jobs', 'GET', tokens.alice)).json();
  assert.deepEqual(listed.jobs.map((j: { id: string; engine: string }) => [j.id, j.engine]), [[old, 'kokoro']]);
  assert.deepEqual(listed.capacity, { limit: 9, free: 9 });
  assert.deepEqual((await (await call('/jobs', 'GET', tokens.admin)).json()).capacity, { limit: 10, free: 10 });
});

test('generation requires a verified email sign-in for readers', async () => {
  const { db, call } = await setup();
  const response = await call('/jobs', 'POST', tokens.bob, input);
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'Audio generation needs a verified email sign-in. Your book is saved.', code: 'unverified' });
  assert.equal(db.table('book_narration_jobs').length, 0);
  assert.equal((await call('/jobs', 'POST', tokens.admin, input)).status, 200);
});

test('each account may have one active job', async () => {
  const { call } = await setup();
  assert.equal((await call('/jobs', 'POST', tokens.alice, input)).status, 200);
  const response = await call('/jobs', 'POST', tokens.alice, input);
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { error: 'You already have a book generating. Wait for it to finish, then try again.', code: 'active_limit' });
  assert.equal((await call('/jobs', 'POST', tokens.admin, input)).status, 200);
  assert.equal((await (await call('/jobs', 'POST', tokens.admin, input)).json()).code, 'active_limit');
});

test('readers are limited to three audiobooks or six attempts per day', async () => {
  let { db, call } = await setup();
  for (let i = 0; i < 3; i++) addJob(db, ids.alice, 'ready', (i + 1) * 60 * minutes);
  addJob(db, ids.alice, 'ready', 25 * 60 * minutes);
  let response = await call('/jobs', 'POST', tokens.alice, input);
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { error: "You have reached today's limit of 3 audiobooks. Your book is saved. Please try again tomorrow.", code: 'daily_limit' });
  ({ db, call } = await setup());
  for (let i = 0; i < 2; i++) addJob(db, ids.alice, 'ready', (i + 1) * 60 * minutes);
  for (let i = 0; i < 3; i++) addJob(db, ids.alice, 'failed', (i + 3) * 60 * minutes);
  assert.equal((await call('/jobs', 'POST', tokens.alice, input)).status, 200);
  db.table('book_narration_jobs').at(-1)!.status = 'failed';
  assert.equal((await (await call('/jobs', 'POST', tokens.alice, input)).json()).code, 'daily_limit');
  for (let i = 0; i < 6; i++) addJob(db, ids.admin, 'ready', (i + 1) * 60 * minutes);
  assert.equal((await call('/jobs', 'POST', tokens.admin, input)).status, 200);
});

test('the tenth slot is held for administrators', async () => {
  const { call, db } = await setup();
  await addReaders(db, 9, 'synthesizing', minutes);
  const response = await call('/jobs', 'POST', tokens.alice, input);
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { error: 'Our audio generators are busy right now. Your book is saved. Please try again in a few minutes.', code: 'busy', capacity: { limit: 9, free: 0 } });
  assert.deepEqual((await (await call('/jobs', 'GET', tokens.admin)).json()).capacity, { limit: 10, free: 1 });
  assert.equal((await call('/jobs', 'POST', tokens.admin, input)).status, 200);
  assert.deepEqual((await (await call('/jobs', 'GET', tokens.admin)).json()).capacity, { limit: 10, free: 0 });
  assert.deepEqual((await (await call('/jobs', 'GET', tokens.alice)).json()).capacity, { limit: 9, free: 0 });
});

test('books over 5,000 spoken words are refused before admission', async () => {
  const { call, db } = await setup();
  const long = source(Array(5001).fill('word').join(' '));
  const response = await call('/jobs', 'POST', tokens.alice, { ...input, source: long });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'This book is longer than the 5,000 word limit for audio. Your book is saved and you can read it.', code: 'too_long' });
  const hidden = { ...input.source, chapters: input.source.chapters.map(c => ({ ...c, paragraphs: [...c.paragraphs, long.chapters[0].text] })) };
  assert.equal((await call('/jobs', 'POST', tokens.alice, { ...input, source: hidden })).status, 400);
  assert.equal(db.table('book_narration_jobs').length, 0);
  assert.equal((await call('/jobs', 'POST', tokens.alice, { ...input, source: source(Array(5000).fill('word').join(' ')) })).status, 200);
});

test('stalled and unclaimed jobs are swept so their slots are freed', async () => {
  const { call, db } = await setup();
  await addReaders(db, 9, 'aligning', 11 * minutes);
  const own = addJob(db, ids.alice, 'queued', 31 * minutes, 31 * minutes);
  const listed = await (await call('/jobs', 'GET', tokens.alice)).json();
  assert.equal(listed.jobs.find((j: { id: string }) => j.id === own).status, 'failed');
  assert.equal(listed.jobs.find((j: { id: string }) => j.id === own).error, 'No audio generator picked this book up. Please try again.');
  assert.deepEqual(listed.capacity, { limit: 9, free: 9 });
  assert.ok(db.table('book_narration_jobs').filter(j => j.account_id !== ids.alice).every(j => j.status === 'failed' && j.error === 'The audio generator stopped responding. Please try again.'));
  assert.equal((await call('/jobs', 'POST', tokens.alice, input)).status, 200);
});

test('finished, swept and unknown jobs cannot be updated by the worker', async () => {
  const { call, db } = await setup();
  const done = addJob(db, ids.alice, 'ready', minutes), stalled = addJob(db, ids.alice, 'packaging', 20 * minutes, 11 * minutes);
  const response = await call(`/worker/jobs/${done}`, 'PATCH', 'worker-secret', { progressPct: 50 });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'This job is no longer active.' });
  await call('/jobs', 'GET', tokens.alice);
  assert.equal((await call(`/worker/jobs/${stalled}`, 'PATCH', 'worker-secret', { status: 'ready', progressPct: 100 })).status, 409);
  assert.equal(db.table('book_narration_jobs').find(j => j.id === stalled)!.status, 'failed');
  assert.equal((await call(`/worker/jobs/${crypto.randomUUID()}`, 'PATCH', 'worker-secret', { progressPct: 50 })).status, 404);
});

test('queued jobs whose dispatch was lost are dispatched again', async () => {
  const original = globalThis.fetch;
  const calls: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => { calls.push({ url: String(url), init }); return new Response('{}'); }) as typeof fetch;
  try {
    const { call, db } = await setup({ modalWebhookUrl: 'https://modal.test/trigger' });
    const { job } = await (await call('/jobs', 'POST', tokens.alice, input)).json();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://modal.test/trigger');
    assert.equal(calls[0].init?.method, 'POST');
    assert.equal((calls[0].init?.headers as Record<string, string>)['X-Worker-Secret'], 'worker-secret');
    assert.deepEqual(JSON.parse(String(calls[0].init?.body)), { jobId: job.id });
    await call('/jobs', 'GET', tokens.alice);
    assert.equal(calls.length, 1);
    const row = db.table('book_narration_jobs').find(j => j.id === job.id)!;
    row.updated_at = ago(3 * minutes);
    await call('/jobs', 'GET', tokens.alice);
    assert.equal(calls.length, 2);
    assert.deepEqual(JSON.parse(String(calls[1].init?.body)), { jobId: job.id });
    assert.ok(Date.parse(row.updated_at) > Date.now() - minutes);
    assert.equal(row.status, 'queued');
  } finally {
    globalThis.fetch = original;
  }
});

test('overlapping job listings dispatch a stale queued job only once', async () => {
  const original = globalThis.fetch;
  let dispatched = 0;
  globalThis.fetch = (async () => { dispatched++; return new Response('{}'); }) as typeof fetch;
  try {
    const { call, db } = await setup({ modalWebhookUrl: 'https://modal.test/trigger' });
    addJob(db, ids.alice, 'queued', 3 * minutes);
    const responses = await Promise.all([call('/jobs', 'GET', tokens.alice), call('/jobs', 'GET', tokens.alice)]);
    assert.deepEqual(responses.map(r => r.status), [200, 200]);
    assert.equal(dispatched, 1);
  } finally {
    globalThis.fetch = original;
  }
});
