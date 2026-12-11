// Routes for a reader's audio jobs: create, list, download.
import { validateNormalizedSource } from "../../packages/core/src/source-package.ts";
import {
  AUDIO_WORD_LIMIT,
  sourceChars,
  sourceWords,
} from "../../packages/core/src/reader-account.ts";
import { type Database, type Account } from "./database.ts";
import { encoder } from "./secrets.ts";
import { fail, json, uuid } from "./http.ts";
import {
  type JobRow,
  presentJob,
  refuse,
  jobFields,
  type EngineRow,
} from "./narration-jobs.ts";
import type { ReaderAuthConfig } from "./auth-config.ts";

export async function handleJobRoutes({
  path,
  req,
  a,
  db,
  capacity,
  dispatch,
  config,
}: {
  path: string;
  req: Request;
  a: Account;
  db: Database;
  capacity: (account: string) => Promise<{ limit: number; free: number }>;
  dispatch: (jobId: string) => void;
  config: ReaderAuthConfig;
}): Promise<Response | null> {
  if (path === "/jobs" && req.method === "POST") {
    const raw = await req.text();
    if (encoder.encode(raw).length > 512000)
      return fail(413, "Request is too large.");
    const b = JSON.parse(raw);
    if (
      !b ||
      typeof b !== "object" ||
      Array.isArray(b) ||
      typeof b.bookId !== "string" ||
      !b.bookId.trim() ||
      b.bookId.length > 160 ||
      typeof b.engine !== "string" ||
      !b.engine ||
      b.engine.length > 100 ||
      (b.voicePreset !== undefined &&
        (typeof b.voicePreset !== "string" || b.voicePreset.length > 200)) ||
      (b.acceptedUsd !== undefined &&
        (typeof b.acceptedUsd !== "number" ||
          !Number.isFinite(b.acceptedUsd) ||
          b.acceptedUsd < 0 ||
          b.acceptedUsd > 100000))
    )
      return fail(400, "Invalid job.");
    let source;
    try {
      source = validateNormalizedSource(b.source);
    } catch {
      return fail(400, "Invalid book source.");
    }
    // The worker speaks each chapter's text; validation guarantees text === paragraphs.join("\n\n").
    const words = sourceWords(source);
    if (words > AUDIO_WORD_LIMIT) return refuse("too_long");
    const now = new Date().toISOString();
    // The price is computed in SQL from this server-side count and the catalog rate; the browser only accepts it.
    const row: JobRow = {
      id: crypto.randomUUID(),
      account_id: a.id,
      book_id: b.bookId,
      title: source.title,
      author: source.author,
      engine: b.engine,
      voice_preset: b.voicePreset ?? null,
      source_json: source,
      status: "queued",
      progress_pct: 0,
      current_chapter: "",
      result_zip_path: null,
      worker_kind: null,
      error: null,
      char_count: sourceChars(source),
      quoted_usd: 0,
      charged_usd: 0,
      engine_used: null,
      created_at: now,
      updated_at: now,
    };
    const result = await db.rpc<string>("book_narration_admit_job", {
      p_job: { ...row, accepted_usd: b.acceptedUsd ?? null },
    });
    if (result === "inactive") return fail(401, "Please sign in again.");
    if (result === "busy")
      return refuse(result, { capacity: await capacity(a.id) });
    if (
      [
        "unverified",
        "active_limit",
        "duplicate_job",
        "daily_limit",
        "bad_engine",
        "price_changed",
        "insufficient_credit",
      ].includes(result)
    )
      return refuse(result);
    if (result !== "created")
      return fail(503, "The reader service is temporarily unavailable.");
    dispatch(row.id);
    const [created] = await db.read<JobRow>(
      "book_narration_jobs",
      { id: row.id },
      jobFields,
    );
    return json({ job: presentJob(created ?? row) });
  }
  if (path === "/narration/engines" && req.method === "GET") {
    const rows = await db.read<EngineRow>(
      "narration_engines",
      { enabled: "true" },
      "id,label,voices,usd_per_10k_chars,text_destination",
    );
    const preferred = (id: string) => Number(id === "qwen-audio-plus");
    rows.sort(
      (a, b) => preferred(b.id) - preferred(a.id) || a.id.localeCompare(b.id),
    );
    return json({
      engines: rows.map((e) => ({
        id: e.id,
        label: e.label,
        voices: (Array.isArray(e.voices) ? e.voices : []).map((v) => ({
          id: v.id,
          label: v.label,
        })),
        usdPer10kChars: Number(e.usd_per_10k_chars),
        textDestination: e.text_destination,
      })),
      creditUsd: Number(
        await db.rpc("book_credit_balance", { p_account: a.id }),
      ),
      free: a.role === "admin",
    });
  }
  if (path === "/jobs" && req.method === "GET") {
    await db.rpc("book_narration_sweep", {});
    const rows = await db.read<JobRow>(
      "book_narration_jobs",
      { account_id: a.id },
      jobFields,
    );
    const stale = Date.now() - 120000;
    for (const r of rows) {
      if (r.status !== "queued" || Date.parse(r.updated_at) >= stale) continue;
      const updatedAt = new Date().toISOString();
      if (
        !(await db.update(
          "book_narration_jobs",
          { id: r.id, status: "queued", updated_at: r.updated_at },
          { updated_at: updatedAt },
        ))
      )
        continue;
      r.updated_at = updatedAt;
      dispatch(r.id); // Recover from a lost or failed dispatch.
    }
    rows.sort((x, y) => y.created_at.localeCompare(x.created_at));
    return json({
      jobs: rows.map(presentJob),
      capacity: await capacity(a.id),
    });
  }
  const bundle = path.match(/^\/jobs\/([a-f0-9-]+)\/bundle$/);
  if (bundle && uuid(bundle[1]) && req.method === "GET") {
    const [row] = await db.read<JobRow>(
      "book_narration_jobs",
      { id: bundle[1], account_id: a.id },
      jobFields,
    );
    if (!row || row.status !== "ready" || !row.result_zip_path)
      return fail(404, "Bundle not found.");
    if (!config.storageSignDownload)
      return fail(503, "Storage is unavailable.");
    return json({
      url: await config.storageSignDownload(row.result_zip_path),
    });
  }
  return null;
}
