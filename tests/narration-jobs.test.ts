import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReaderApi, digest, type ReaderAuthConfig } from '../server/reader-api';
import { fixtureDatabase, ids, type MemoryDatabase } from './fixtures/reader-database';
import { parseMarkdownToSource } from '../packages/core/src/source-package';
import { narrationFailureMessage, quoteUsd, sourceChars } from '../packages/core/src/reader-account';

const tokens = { alice: 'a'.repeat(64), bob: 'b'.repeat(64), admin: 'c'.repeat(64) };
const source = (body = 'Hello.') => parseMarkdownToSource(`# Title\n\n## Chapter\n${body}`);
const input = { bookId: 'book', source: source(), engine: 'qwen', acceptedUsd: 1 };
const quote = quoteUsd(sourceChars(input.source), 0.35);
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const minutes = 60000;
const busyMessage = 'All resources are currently in use. Your book is saved — please try again later.';

async function setup(config: ReaderAuthConfig = {}) {
  const db = await fixtureDatabase();
  for (const [name, token] of Object.entries(tokens)) await db.insert('book_reader_sessions', { account_id: ids[name as keyof typeof ids], token_hash: await digest(token), expires_at: new Date(Date.now() + 60000).toISOString(), session_version: 0 });
  // Alice signed in through verified email; Bob is a legacy username account.
  await db.update('book_reader_accounts', { id: ids.alice }, { supabase_user_id: '44444444-4444-4444-8444-444444444444', email: 'alice@example.test' });
  db.addLedger(ids.alice, 10, null, 'grant');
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
  assert.deepEqual([job.charCount, job.quotedUsd, job.chargedUsd, job.engineUsed], [6, 0.0003, 0.0003, undefined]);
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

test('disabled engines and unknown voices are refused while older jobs stay listed', async () => {
  const { db, call } = await setup();
  for (const body of [{ engine: 'chatterbox' }, { engine: 'kokoro' }, { engine: 'unknown' }, { voicePreset: 'unknown-voice' }, { engine: 'qwen-audio-plus', voicePreset: 'unknown-voice' }]) {
    const response = await call('/jobs', 'POST', tokens.alice, { ...input, ...body });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'This voice is not available. Choose another voice. Your book is saved.', code: 'bad_engine' });
  }
  assert.equal((await call('/jobs', 'POST', tokens.alice, { ...input, engine: 42 })).status, 400);
  assert.equal(db.table('book_narration_jobs').length, 0);
  assert.equal(db.creditBalance(ids.alice), 10);
  const old = addJob(db, ids.alice, 'ready', 48 * 60 * minutes, 48 * 60 * minutes, 'kokoro');
  const listed = await (await call('/jobs', 'GET', tokens.alice)).json();
  assert.deepEqual(listed.jobs.map((j: { id: string; engine: string }) => [j.id, j.engine]), [[old, 'kokoro']]);
  assert.deepEqual(listed.capacity, { limit: 45, free: 45 });
  assert.deepEqual((await (await call('/jobs', 'GET', tokens.admin)).json()).capacity, { limit: 50, free: 50 });
});

test('generation requires a verified email sign-in for readers', async () => {
  const { db, call } = await setup();
  const response = await call('/jobs', 'POST', tokens.bob, input);
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'Audio generation needs a verified email sign-in. Your book is saved.', code: 'unverified' });
  assert.equal(db.table('book_narration_jobs').length, 0);
  assert.equal((await call('/jobs', 'POST', tokens.admin, input)).status, 200);
});

test('readers may queue five distinct book and voice pairs in parallel', async () => {
  const { call, db } = await setup();
  const jobs = [
    { ...input, voicePreset: 'stoic-calm' },
    { ...input, voicePreset: 'british-editorial' },
    ...[2, 3, 4].map(i => ({ ...input, bookId: `book-${i}`, voicePreset: 'stoic-calm' })),
  ];
  const responses = await Promise.all(jobs.map(job => call('/jobs', 'POST', tokens.alice, job)));
  assert.deepEqual(responses.map(r => r.status), [200, 200, 200, 200, 200]);
  const response = await call('/jobs', 'POST', tokens.alice, { ...input, bookId: 'book-5' });
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { error: busyMessage, code: 'active_limit' });
  assert.equal(db.table('book_narration_jobs').length, 5);
});

test('overlapping requests for the same account, book and voice admit exactly one job', async () => {
  const { call, db } = await setup();
  const job = { ...input, voicePreset: 'stoic-calm' };
  const responses = await Promise.all([
    call('/jobs', 'POST', tokens.alice, job),
    call('/jobs', 'POST', tokens.alice, { ...job, engine: 'qwen-audio-plus' }),
  ]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  assert.deepEqual(await responses.find(r => r.status === 409)!.json(), {
    error: 'Audio for this book and voice is already being created.',
    code: 'duplicate_job',
  });
  assert.equal(db.table('book_credit_ledger').filter(row => row.reason === 'debit').length, 1);
  assert.equal((await call('/jobs', 'POST', tokens.admin, job)).status, 200);
  assert.equal((await call('/jobs', 'POST', tokens.admin, job)).status, 409);
});

test('readers are limited to ten non-failed jobs or fifteen attempts per day', async () => {
  let { db, call } = await setup();
  for (let i = 0; i < 9; i++) addJob(db, ids.alice, 'ready', (i + 1) * 60 * minutes);
  addJob(db, ids.alice, 'ready', 25 * 60 * minutes);
  assert.equal((await call('/jobs', 'POST', tokens.alice, input)).status, 200);
  let response = await call('/jobs', 'POST', tokens.alice, { ...input, bookId: 'another' });
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { error: "You have reached today's audio creation limit. Your book is saved — please try again tomorrow.", code: 'daily_limit' });
  ({ db, call } = await setup());
  for (let i = 0; i < 8; i++) addJob(db, ids.alice, 'ready', (i + 1) * 60 * minutes);
  for (let i = 0; i < 6; i++) addJob(db, ids.alice, 'failed', (i + 9) * 60 * minutes);
  assert.equal((await call('/jobs', 'POST', tokens.alice, input)).status, 200);
  response = await call('/jobs', 'POST', tokens.alice, { ...input, bookId: 'another' });
  assert.equal(response.status, 429);
  assert.equal((await response.json()).code, 'daily_limit');
  for (let i = 0; i < 15; i++) addJob(db, ids.admin, 'ready', (i + 1) * 60 * minutes);
  assert.equal((await call('/jobs', 'POST', tokens.admin, input)).status, 200);
});

test('reader admission reserves five of the fifty global slots for administrators', async () => {
  const { call, db } = await setup();
  await addReaders(db, 44, 'synthesizing', minutes);
  assert.equal((await call('/jobs', 'POST', tokens.alice, input)).status, 200);
  const response = await call('/jobs', 'POST', tokens.alice, { ...input, bookId: 'another' });
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { error: busyMessage, code: 'busy', capacity: { limit: 45, free: 0 } });
  assert.deepEqual((await (await call('/jobs', 'GET', tokens.admin)).json()).capacity, { limit: 50, free: 5 });
  for (let i = 0; i < 5; i++)
    assert.equal((await call('/jobs', 'POST', tokens.admin, { ...input, bookId: `admin-${i}` })).status, 200);
  const full = await call('/jobs', 'POST', tokens.admin, input);
  assert.equal(full.status, 429);
  assert.deepEqual(await full.json(), { error: busyMessage, code: 'busy', capacity: { limit: 50, free: 0 } });
});

test('an administrator can use all fifty slots and reader capacity reflects global usage', async () => {
  const { call } = await setup();
  for (let i = 0; i < 49; i++)
    assert.equal((await call('/jobs', 'POST', tokens.admin, { ...input, bookId: `admin-${i}` })).status, 200);
  assert.deepEqual((await (await call('/jobs', 'GET', tokens.alice)).json()).capacity, { limit: 45, free: 1 });
  assert.equal((await call('/jobs', 'POST', tokens.admin, input)).status, 200);
  assert.equal((await (await call('/jobs', 'POST', tokens.admin, { ...input, bookId: 'another' })).json()).code, 'busy');
  assert.equal((await (await call('/jobs', 'POST', tokens.alice, input)).json()).code, 'busy');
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
  assert.deepEqual(listed.capacity, { limit: 45, free: 45 });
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

test('the engine list shows enabled engines, credit and whether generation is free', async () => {
  const { db, call } = await setup();
  assert.equal((await call('/narration/engines')).status, 401);
  const reader = await (await call('/narration/engines', 'GET', tokens.alice)).json();
  assert.deepEqual(reader.engines.map((e: { id: string }) => e.id), ['qwen-audio-plus', 'qwen']);
  assert.equal(reader.engines[0].usdPer10kChars, 0.3);
  assert.equal(reader.engines[0].textDestination, 'Alibaba Cloud (Singapore); Modal fallback');
  assert.deepEqual(reader.engines[1], {
    id: 'qwen', label: 'Qwen3-TTS', usdPer10kChars: 0.35, textDestination: 'Modal',
    voices: [['stoic-calm', 'Stoic Calm'], ['warm-storyteller', 'Warm Storyteller'], ['modern-conversational', 'Modern Conversational'], ['academic-crisp', 'Academic Crisp'], ['british-editorial', 'British Editorial']].map(([id, label]) => ({ id, label })),
  });
  assert.equal(reader.creditUsd, 10);
  assert.equal(reader.free, false);
  const admin = await (await call('/narration/engines', 'GET', tokens.admin)).json();
  assert.deepEqual([admin.creditUsd, admin.free], [0, true]);
  db.table('narration_engines').find(e => e.id === 'qwen-audio-plus')!.enabled = false;
  const enabled = await (await call('/narration/engines', 'GET', tokens.alice)).json();
  assert.deepEqual(enabled.engines.map((e: { id: string }) => e.id), ['qwen']);
});

test('reader failure messages hide provider errors and preserve known messages', () => {
  const unavailable = 'Audio narration is temporarily unavailable. Your book is saved — please try again shortly.';
  assert.equal(narrationFailureMessage('Qwen-Audio 3.1 Plus is not available right now. Choose another voice engine. Your book is saved.'), unavailable);
  for (const message of [unavailable, busyMessage, 'Audio for this book and voice is already being created.'])
    assert.equal(narrationFailureMessage(message), message);
  assert.equal(narrationFailureMessage('Alibaba raised an error'), 'Audio generation failed. Please try again.');
});

test('quotes round up to the next 0.0001 USD', () => {
  assert.equal(quoteUsd(6, 0.35), 0.0003);
  assert.equal(quoteUsd(10000, 0.35), 0.35);
  assert.equal(quoteUsd(10001, 0.3), 0.3001);
  assert.equal(quoteUsd(1, 0.3), 0.0001);
  assert.equal(quoteUsd(0, 0.35), 0);
  assert.equal(sourceChars(source('Hello world.\n\nAgain.')), 'Hello world.\n\nAgain.'.length);
});

test('administrators are never charged', async () => {
  const { db, call } = await setup();
  const response = await call('/jobs', 'POST', tokens.admin, { bookId: 'book', source: source(), engine: 'qwen', voicePreset: 'british-editorial' });
  assert.equal(response.status, 200);
  const { job } = await response.json();
  assert.deepEqual([job.quotedUsd, job.chargedUsd, job.voicePreset], [quote, 0, 'british-editorial']);
  assert.equal(db.table('book_credit_ledger').filter(x => x.account_id === ids.admin).length, 0);
});

test('readers must accept the current price and have enough credit', async () => {
  const { db, call } = await setup();
  for (const acceptedUsd of [undefined, quote - 0.0001, 0]) {
    const response = await call('/jobs', 'POST', tokens.alice, { ...input, acceptedUsd });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, 'price_changed');
  }
  for (const acceptedUsd of [-1, '1', Infinity]) assert.equal((await call('/jobs', 'POST', tokens.alice, { ...input, acceptedUsd })).status, 400);
  db.table('narration_engines').find(e => e.id === 'qwen')!.usd_per_10k_chars = 0.7;
  assert.equal((await (await call('/jobs', 'POST', tokens.alice, { ...input, acceptedUsd: quote })).json()).code, 'price_changed');
  db.table('narration_engines').find(e => e.id === 'qwen')!.usd_per_10k_chars = 0.35;
  db.addLedger(ids.alice, quote - 10.0001, null, 'grant');
  const poor = await call('/jobs', 'POST', tokens.alice, { ...input, acceptedUsd: quote });
  assert.equal(poor.status, 402);
  assert.deepEqual(await poor.json(), { error: 'You do not have enough audio credit for this book. Your book is saved.', code: 'insufficient_credit' });
  assert.equal(db.table('book_narration_jobs').length, 0);
  db.addLedger(ids.alice, 0.0001, null, 'grant');
  const { job } = await (await call('/jobs', 'POST', tokens.alice, { ...input, acceptedUsd: quote })).json();
  assert.deepEqual([job.quotedUsd, job.chargedUsd], [quote, quote]);
  assert.equal(db.creditBalance(ids.alice), 0);
});

test('a failed job refunds its charge exactly once from the worker or the sweep', async () => {
  const { db, call } = await setup();
  const { job } = await (await call('/jobs', 'POST', tokens.alice, input)).json();
  assert.equal(db.creditBalance(ids.alice), 10 - quote);
  await call('/worker/claim', 'POST', 'worker-secret', {});
  assert.equal((await call(`/worker/jobs/${job.id}`, 'PATCH', 'worker-secret', { engineUsed: 'qwen', progressPct: 50 })).status, 200);
  assert.equal(db.creditBalance(ids.alice), 10 - quote);
  assert.equal((await call(`/worker/jobs/${job.id}`, 'PATCH', 'worker-secret', { status: 'failed', error: 'Out of memory' })).status, 200);
  assert.equal(db.creditBalance(ids.alice), 10);
  assert.equal((await call(`/worker/jobs/${job.id}`, 'PATCH', 'worker-secret', { status: 'synthesizing' })).status, 409);
  assert.equal((await call(`/worker/jobs/${job.id}`, 'PATCH', 'worker-secret', { status: 'failed' })).status, 409);
  const listed = (await (await call('/jobs', 'GET', tokens.alice)).json()).jobs[0];
  assert.deepEqual([listed.status, listed.chargedUsd, listed.quotedUsd, listed.engineUsed], ['failed', 0, quote, 'qwen']);
  const { job: second } = await (await call('/jobs', 'POST', tokens.alice, input)).json();
  assert.equal(db.creditBalance(ids.alice), 10 - quote);
  await call('/worker/claim', 'POST', 'worker-secret', {});
  db.table('book_narration_jobs').find(j => j.id === second.id)!.updated_at = ago(11 * minutes);
  await call('/jobs', 'GET', tokens.alice);
  await call('/jobs', 'GET', tokens.alice);
  assert.equal(db.table('book_narration_jobs').find(j => j.id === second.id)!.status, 'failed');
  assert.equal(db.creditBalance(ids.alice), 10);
  const ledger = db.table('book_credit_ledger').filter(x => x.account_id === ids.alice).map(x => [x.reason, x.amount_usd, x.job_id]);
  assert.deepEqual(ledger, [['grant', 10, null], ['debit', -quote, job.id], ['refund', quote, job.id], ['debit', -quote, second.id], ['refund', quote, second.id]]);
  await assert.rejects(db.update('book_narration_jobs', { id: second.id }, { status: 'queued' }));
});

test('the worker may report the fallback engine and compute time without altering the accepted charge', async () => {
  const { db, call } = await setup();
  const { job } = await (await call('/jobs', 'POST', tokens.alice, { ...input, engine: 'qwen-audio-plus' })).json();
  const alibabaQuote = quoteUsd(sourceChars(input.source), 0.3);
  for (const body of [{ engineUsed: 'kokoro' }, { engineUsed: 'unknown' }, { engineUsed: 1 }, { computeSeconds: -1 }, { computeSeconds: 1000001 }, { computeSeconds: '5' }, { computeSeconds: null }])
    assert.equal((await call(`/worker/jobs/${job.id}`, 'PATCH', 'worker-secret', body)).status, 400, JSON.stringify(body));
  assert.equal((await call(`/worker/jobs/${job.id}`, 'PATCH', 'worker-secret', { engineUsed: 'qwen', computeSeconds: 12.5 })).status, 200);
  assert.equal((await call(`/worker/jobs/${job.id}`, 'PATCH', 'worker-secret', { computeSeconds: 1000000 })).status, 200);
  const row = db.table('book_narration_jobs').find(j => j.id === job.id)!;
  assert.deepEqual([row.engine, row.engine_used, row.compute_seconds, row.charged_usd], ['qwen-audio-plus', 'qwen', 1000000, alibabaQuote]);
  assert.equal((await (await call('/jobs', 'GET', tokens.alice)).json()).jobs[0].engineUsed, 'qwen');
});

test('only administrators grant credit and balances never go negative', async () => {
  const { call } = await setup();
  const grant = (amountUsd: unknown, id = ids.bob, token = tokens.admin) => call(`/admin/accounts/${id}/credit`, 'POST', token, { amountUsd });
  assert.equal((await grant(5, ids.bob, tokens.alice)).status, 403);
  assert.equal((await grant(5, ids.alice, tokens.alice)).status, 403);
  assert.deepEqual(await (await grant(2.5)).json(), { creditUsd: 2.5 });
  for (const amount of [0, 1000.0001, -1001, 0.00001, '1', null, Infinity]) assert.equal((await grant(amount)).status, 400, String(amount));
  const negative = await grant(-3);
  assert.equal(negative.status, 400);
  assert.equal((await negative.json()).error, 'Audio credit cannot go below zero.');
  assert.deepEqual(await (await grant(-2.4999)).json(), { creditUsd: 0.0001 });
  assert.deepEqual(await (await grant(1000)).json(), { creditUsd: 1000.0001 });
  assert.equal((await grant(1, crypto.randomUUID())).status, 404);
  const { accounts } = await (await call('/admin/accounts', 'GET', tokens.admin)).json();
  assert.deepEqual(Object.fromEntries(accounts.map((x: { id: string; creditUsd: number }) => [x.id, x.creditUsd])), { [ids.alice]: 10, [ids.bob]: 1000.0001, [ids.admin]: 0 });
});
