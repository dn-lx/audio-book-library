// Routes under /worker/: used only by the audio worker, with its own secret.
import { type Database } from "./database.ts";
import { digest } from "./secrets.ts";
import { fail, json, uuid } from "./http.ts";
import {
  type JobRow,
  presentJob,
  workerEngines,
  statuses,
} from "./narration-jobs.ts";
import type { ReaderAuthConfig } from "./auth-config.ts";

export async function handleWorkerRoutes({
  path,
  req,
  config,
  db,
}: {
  path: string;
  req: Request;
  config: ReaderAuthConfig;
  db: Database;
}): Promise<Response | null> {
  if (path.startsWith("/worker/")) {
    const supplied = req.headers
      .get("authorization")
      ?.match(/^Bearer (.+)$/)?.[1];
    if (!config.workerSecret || !supplied)
      return fail(401, "Worker authentication required.");
    const expectedHash = await digest(config.workerSecret),
      suppliedHash = await digest(supplied);
    let diff = 0;
    for (let i = 0; i < expectedHash.length; i++)
      diff |= expectedHash.charCodeAt(i) ^ suppliedHash.charCodeAt(i);
    if (diff) return fail(401, "Worker authentication required.");
    if (path === "/worker/claim" && req.method === "POST") {
      const b = await req.json();
      if (
        !b ||
        typeof b !== "object" ||
        Array.isArray(b) ||
        (b.workerKind !== undefined &&
          (typeof b.workerKind !== "string" || b.workerKind.length > 100))
      )
        return fail(400, "Invalid request.");
      const rows = await db.read<JobRow>("book_narration_jobs", {
        status: "queued",
      });
      rows.sort(
        (a, b) =>
          a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
      );
      const row = rows[0];
      if (!row) return json({ job: null });
      if (!config.storageSignUpload)
        return fail(503, "Storage is unavailable.");
      const resultZipPath = `${row.id}.zip`;
      const uploadUrl = await config.storageSignUpload(resultZipPath);
      const updated = {
        status: "synthesizing",
        worker_kind: b.workerKind || "colab",
        updated_at: new Date().toISOString(),
      };
      if (
        !(await db.update(
          "book_narration_jobs",
          { id: row.id, status: "queued" },
          updated,
        ))
      )
        return json({ job: null });
      return json({
        job: presentJob({ ...row, ...updated }),
        source: row.source_json,
        resultZipPath,
        uploadUrl,
      });
    }
    const match = path.match(/^\/worker\/jobs\/([a-f0-9-]+)$/);
    if (match && uuid(match[1]) && req.method === "PATCH") {
      const b = await req.json();
      if (
        !b ||
        typeof b !== "object" ||
        Array.isArray(b) ||
        !Object.keys(b).length ||
        Object.keys(b).some(
          (k) =>
            ![
              "status",
              "progressPct",
              "currentChapter",
              "resultZipPath",
              "error",
              "engineUsed",
              "computeSeconds",
            ].includes(k),
        ) ||
        (b.engineUsed !== undefined && !workerEngines.includes(b.engineUsed)) ||
        (b.computeSeconds !== undefined &&
          (typeof b.computeSeconds !== "number" ||
            !Number.isFinite(b.computeSeconds) ||
            b.computeSeconds < 0 ||
            b.computeSeconds > 1000000)) ||
        (b.status !== undefined && !statuses.includes(b.status)) ||
        (b.progressPct !== undefined &&
          (!Number.isInteger(b.progressPct) ||
            b.progressPct < 0 ||
            b.progressPct > 100)) ||
        (b.currentChapter !== undefined &&
          (typeof b.currentChapter !== "string" ||
            b.currentChapter.length > 500)) ||
        (b.error !== undefined &&
          (typeof b.error !== "string" || b.error.length > 2000)) ||
        (b.resultZipPath !== undefined && b.resultZipPath !== `${match[1]}.zip`)
      )
        return fail(400, "Invalid job update.");
      const changes: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      for (const [key, column] of Object.entries({
        status: "status",
        progressPct: "progress_pct",
        currentChapter: "current_chapter",
        resultZipPath: "result_zip_path",
        error: "error",
        engineUsed: "engine_used",
        computeSeconds: "compute_seconds",
      }))
        if (b[key] !== undefined) changes[column] = b[key];
      const [current] = await db.read<JobRow>(
        "book_narration_jobs",
        { id: match[1] },
        "id,status",
      );
      if (!current) return fail(404, "Job not found.");
      if (
        current.status === "ready" ||
        current.status === "failed" ||
        !(await db.update(
          "book_narration_jobs",
          { id: match[1], status: current.status },
          changes,
        ))
      )
        return fail(409, "This job is no longer active.");
      return json({ ok: true });
    }
    return json({ error: "This address was not found." }, 404);
  }
  return null;
}
