import {
  type Database,
  DatabaseFailure,
  passwordHash,
  type Account,
} from "../../server/reader-api";
export class MemoryDatabase implements Database {
  tables: Record<string, Record<string, any>[]> = {};
  table(name: string) {
    return (this.tables[name] ||= []);
  }
  async read<T = Record<string, unknown>>(
    t: string,
    f: Record<string, string> = {},
    select = "*",
  ): Promise<T[]> {
    return structuredClone(
      this.table(t)
        .filter((row) =>
          Object.entries(f).every(([k, v]) => String(row[k]) === v),
        )
        .map((row) =>
          select === "*"
            ? row
            : Object.fromEntries(select.split(",").map((k) => [k, row[k]])),
        ),
    ) as T[];
  }
  async insert(t: string, v: Record<string, unknown>) {
    if (
      t === "book_reader_accounts" &&
      this.table(t).some((row) => row.username === v.username)
    )
      throw new DatabaseFailure("23505");
    this.table(t).push(structuredClone(v));
  }
  async update(
    t: string,
    f: Record<string, string>,
    v: Record<string, unknown>,
  ) {
    let changed = false;
    for (const row of this.table(t))
      if (Object.entries(f).every(([k, x]) => row[k] === x)) {
        if (t === "book_narration_jobs") this.refundNarration(row, v.status);
        Object.assign(row, v);
        changed = true;
      }
    return changed;
  }
  async remove(t: string, f: Record<string, string>) {
    this.tables[t] = this.table(t).filter(
      (row) => !Object.entries(f).every(([k, x]) => row[k] === x),
    );
  }
  async rpc<T>(name: string, a: Record<string, any>): Promise<T> {
    let result: unknown;
    if (name === "book_reader_consume_attempt") {
      let row = this.table("book_reader_rate_limits").find(
        (x) => x.key === a.p_key,
      );
      if (!row) {
        row = { key: a.p_key, hits: 0 };
        this.table("book_reader_rate_limits").push(row);
      }
      result = ++row.hits <= a.p_limit;
    } else if (name === "book_reader_issue_session") {
      const row = this.table("book_reader_accounts").find(
        (x) => x.id === a.p_account,
      );
      result = !!row?.active && row.session_version === a.p_version;
      if (result)
        await this.insert("book_reader_sessions", {
          token_hash: a.p_hash,
          account_id: a.p_account,
          expires_at: a.p_expires,
          session_version: a.p_version,
        });
    } else if (name === "book_reader_set_access") {
      const row = this.table("book_reader_accounts").find(
        (x) => x.id === a.p_account,
      );
      if (row) {
        row.active = a.p_active;
        row.session_version++;
      }
      await this.remove("book_reader_sessions", { account_id: a.p_account });
    } else if (name === "book_reader_write_state") {
      const row = this.table("book_reader_state").find(
        (x) => x.account_id === a.p_account && x.key === a.p_key,
      );
      // Mirrors the limits in 20261206000000_reader_state_limits.sql.
      const held = this.table("book_reader_state").filter((x) => x.account_id === a.p_account);
      const size = (v: unknown) => (v == null ? 0 : Buffer.byteLength(JSON.stringify(v)));
      const used = held.reduce((n, x) => n + size(x.value), 0);
      const applies = row ? row.revision === a.p_revision : a.p_revision === 0;
      const grows = size(a.p_value) > size(row?.value);
      if (applies && ((!row && held.length >= 3000) || (grows && used - size(row?.value) + size(a.p_value) > 4194304)))
        throw new DatabaseFailure("BR001");
      if (row && row.revision === a.p_revision) {
        row.value = structuredClone(a.p_value);
        result = ++row.revision;
      } else if (!row && a.p_revision === 0) {
        await this.insert("book_reader_state", {
          account_id: a.p_account,
          key: a.p_key,
          value: a.p_value,
          revision: 1,
        });
        result = 1;
      } else result = null;
    } else if (name === "book_reader_claim_invite") {
      const row = this.table("book_reader_invites").find(
        (x) =>
          x.token_hash === a.p_hash &&
          !x.used_at &&
          Date.parse(x.expires_at) > Date.now(),
      );
      if (!row) result = null;
      else {
        if (
          this.table("book_reader_accounts").some(
            (x) => x.username === a.p_username,
          )
        )
          throw Error("Duplicate");
        row.used_at = new Date().toISOString();
        const id = crypto.randomUUID();
        await this.insert("book_reader_accounts", {
          id,
          username: a.p_username,
          display_name: a.p_name,
          password_hash: a.p_password,
          role: row.role,
          active: true,
          session_version: 0,
        });
        result = id;
      }
    } else if (name === "book_narration_sweep") {
      this.sweepNarration();
      result = null;
    } else if (name === "book_narration_admit_job") {
      result = this.admitNarration(a.p_job);
    } else if (name === "book_narration_capacity") {
      const admin = this.table("book_reader_accounts").some(
        (x) => x.id === a.p_account && x.role === "admin",
      );
      const { total, readers } = this.activeNarration();
      result = admin
        ? { limit: 50, free: Math.max(0, 50 - total) }
        : { limit: 45, free: Math.max(0, Math.min(50 - total, 45 - readers)) };
    } else if (name === "book_credit_balance") {
      result = this.creditBalance(a.p_account);
    } else if (name === "book_credit_adjust") {
      const amount = a.p_amount;
      const balance = this.creditBalance(a.p_account) + amount;
      if (
        typeof amount !== "number" ||
        amount === 0 ||
        Math.abs(amount) > 1000 ||
        Math.round(amount * 1e4) / 1e4 !== amount ||
        !this.table("book_reader_accounts").some((x) => x.id === a.p_account) ||
        balance < -1e-9
      )
        result = null;
      else {
        this.addLedger(a.p_account, amount, null, "grant");
        result = this.creditBalance(a.p_account);
      }
    } else throw Error("Unknown RPC");
    return result as T;
  }
  sweepNarration() {
    const now = Date.now(),
      stamp = new Date(now).toISOString();
    for (const job of this.table("book_narration_jobs"))
      if (
        ["synthesizing", "aligning", "packaging"].includes(job.status) &&
        Date.parse(job.updated_at) < now - 600000
      ) {
        this.refundNarration(job, "failed");
        Object.assign(job, {
          status: "failed",
          error: "The audio generator stopped responding. Please try again.",
          updated_at: stamp,
        });
      } else if (
        job.status === "queued" &&
        Date.parse(job.created_at) < now - 1800000
      ) {
        this.refundNarration(job, "failed");
        Object.assign(job, {
          status: "failed",
          error: "No audio generator picked this book up. Please try again.",
          updated_at: stamp,
        });
      }
  }
  /** Mirrors the book_narration_jobs_refund trigger. */
  refundNarration(job: Record<string, any>, status: unknown) {
    if (status === undefined || status === job.status) return;
    if (job.status === "failed")
      throw new DatabaseFailure("P0001");
    if (status !== "failed") return;
    const ledger = this.table("book_credit_ledger");
    const debit = ledger.find((x) => x.job_id === job.id && x.reason === "debit");
    if (debit && !ledger.some((x) => x.job_id === job.id && x.reason === "refund"))
      this.addLedger(debit.account_id, -debit.amount_usd, job.id, "refund");
    job.charged_usd = 0;
  }
  creditBalance(account: string) {
    const units = this.table("book_credit_ledger")
      .filter((x) => x.account_id === account)
      .reduce((n, x) => n + Math.round(x.amount_usd * 1e4), 0);
    return units / 1e4;
  }
  addLedger(account: string, amount: number, job: string | null, reason: string) {
    const ledger = this.table("book_credit_ledger");
    if (job && ledger.some((x) => x.job_id === job && x.reason === reason))
      throw new DatabaseFailure("23505");
    ledger.push({
      id: ledger.length + 1,
      account_id: account,
      amount_usd: amount,
      job_id: job,
      reason,
      created_at: new Date().toISOString(),
    });
  }
  activeNarration() {
    const admins = new Set(
      this.table("book_reader_accounts")
        .filter((x) => x.role === "admin")
        .map((x) => x.id),
    );
    const active = this.table("book_narration_jobs").filter((x) =>
      activeStatuses.includes(x.status),
    );
    return {
      total: active.length,
      readers: active.filter((x) => !admins.has(x.account_id)).length,
    };
  }
  admitNarration(job: Record<string, any>) {
    this.sweepNarration();
    const account = this.table("book_reader_accounts").find(
      (x) => x.id === job.account_id,
    );
    if (!account || account.active !== true) return "inactive";
    const admin = account.role === "admin";
    if (!admin && (account.supabase_user_id == null || !account.email?.trim()))
      return "unverified";
    const engine = this.table("narration_engines").find(
      (x) => x.id === job.engine,
    );
    if (
      !engine ||
      engine.enabled !== true ||
      (job.voice_preset != null &&
        !engine.voices.some((v: { id: string }) => v.id === job.voice_preset))
    )
      return "bad_engine";
    if (!Number.isInteger(job.char_count) || job.char_count < 0)
      return "invalid";
    const own = this.table("book_narration_jobs").filter(
      (x) => x.account_id === account.id,
    );
    const active = own.filter((x) => activeStatuses.includes(x.status));
    if (active.some((x) => x.book_id === job.book_id && (x.voice_preset ?? "") === (job.voice_preset ?? "")))
      return "duplicate_job";
    if (!admin && active.length >= 5) return "active_limit";
    const today = own.filter(
      (x) => Date.parse(x.created_at) > Date.now() - 86400000,
    );
    if (
      !admin &&
      (today.filter((x) => x.status !== "failed").length >= 10 ||
        today.length >= 15)
    )
      return "daily_limit";
    const { total, readers } = this.activeNarration();
    if (total >= 50 || (!admin && readers >= 45)) return "busy";
    // Exact decimal arithmetic in SQL; rates have at most 4 decimals.
    const quote =
      Math.ceil((job.char_count * Math.round(engine.usd_per_10k_chars * 1e4)) / 1e4) / 1e4;
    const charge = admin ? 0 : quote;
    if (!admin && (typeof job.accepted_usd !== "number" || job.accepted_usd < quote))
      return "price_changed";
    if (!admin && this.creditBalance(account.id) < quote)
      return "insufficient_credit";
    const now = new Date().toISOString();
    this.table("book_narration_jobs").push({
      id: job.id,
      account_id: account.id,
      book_id: job.book_id,
      title: job.title,
      author: job.author ?? "",
      engine: job.engine,
      voice_preset: job.voice_preset ?? null,
      source_json: structuredClone(job.source_json),
      status: "queued",
      progress_pct: 0,
      current_chapter: "",
      result_zip_path: null,
      worker_kind: null,
      error: null,
      char_count: job.char_count,
      quoted_usd: quote,
      charged_usd: charge,
      engine_used: null,
      compute_seconds: null,
      created_at: now,
      updated_at: now,
    });
    if (charge > 0) this.addLedger(account.id, -charge, job.id, "debit");
    return "created";
  }
}
const activeStatuses = ["queued", "synthesizing", "aligning", "packaging"];
export const testPassword = "Twelve words make a quiet chapter.";
export const ids = {
  alice: "11111111-1111-4111-8111-111111111111",
  bob: "22222222-2222-4222-8222-222222222222",
  admin: "33333333-3333-4333-8333-333333333333",
};
export async function fixtureDatabase() {
  const db = new MemoryDatabase(),
    hash = await passwordHash(testPassword);
  for (const [name, id] of Object.entries(ids))
    await db.insert("book_reader_accounts", {
      id,
      username: name,
      display_name: name[0].toUpperCase() + name.slice(1),
      role: name === "admin" ? "admin" : "reader",
      active: true,
      password_hash: hash,
      session_version: 0,
    });
  // Mirrors the seed in 20261204000000_voice_catalog_and_credit.sql.
  const voices = ["stoic-calm", "warm-storyteller", "modern-conversational", "academic-crisp", "british-editorial"]
    .map((id) => ({ id, label: id.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ") }));
  db.tables.narration_engines = [
    { id: "chatterbox", label: "Chatterbox", runner: "colab", model: "chatterbox", voices: [], usd_per_10k_chars: 0, enabled: false, text_destination: "Colab", licence: "MIT" },
    { id: "kokoro", label: "Kokoro", runner: "colab", model: "kokoro", voices: [], usd_per_10k_chars: 0, enabled: false, text_destination: "Colab", licence: "Apache-2.0" },
    { id: "qwen", label: "Qwen3-TTS", runner: "modal", model: "Qwen/Qwen3-TTS-12Hz-1.7B-Base", voices, usd_per_10k_chars: 0.35, enabled: true, text_destination: "Modal", licence: "Apache-2.0" },
    { id: "qwen-audio-plus", label: "Qwen-Audio 3.1 Plus", runner: "alibaba", model: "qwen-audio-3.1-tts-plus", voices, usd_per_10k_chars: 0.3, enabled: true, text_destination: "Alibaba Cloud (Singapore); Modal fallback", licence: "Alibaba Cloud Model Studio terms" },
  ];
  return db;
}
