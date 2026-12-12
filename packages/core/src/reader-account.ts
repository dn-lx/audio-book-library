/**
 * How the apps talk to the reader API, and how bookmarks, notes and reading
 * places stay in step between devices. Used by web and mobile.
 */
export type NarrationJob = {
  id: string;
  bookId: string;
  title: string;
  author: string;
  engine: string;
  voicePreset?: string;
  status:
    | "queued"
    | "synthesizing"
    | "aligning"
    | "packaging"
    | "ready"
    | "failed";
  progressPct: number;
  currentChapter: string;
  workerKind?: string;
  error?: string;
  charCount: number;
  quotedUsd: number;
  chargedUsd: number;
  engineUsed?: string;
  createdAt: string;
  updatedAt: string;
};
export type NarrationCapacity = { limit: number; free: number };
const narrationUnavailable =
  "Audio narration is temporarily unavailable. Your book is saved — please try again shortly.";
/** Job errors written for readers. Anything else is raw worker output and stays in the database. */
const readerNarrationErrors = [
  "No audio generator picked this book up. Please try again.",
  "The audio generator stopped responding. Please try again.",
  "This voice is not available. Choose another voice. Your book is saved.",
  "All resources are currently in use. Your book is saved — please try again later.",
  narrationUnavailable,
  "Audio for this book and voice is already being created.",
  "Audio generation failed. Please try again.",
];
export function narrationFailureMessage(error?: string | null): string {
  if (
    error ===
    "Qwen-Audio 3.1 Plus is not available right now. Choose another voice engine. Your book is saved."
  )
    return narrationUnavailable;
  return error && readerNarrationErrors.includes(error)
    ? error
    : "Audio generation failed. Please try again.";
}
export type NarrationEngine = {
  id: string;
  label: string;
  voices: { id: string; label: string }[];
  usdPer10kChars: number;
  textDestination: string;
};
export type NarrationCatalog = {
  engines: NarrationEngine[];
  creditUsd: number;
  free: boolean;
};
/** Characters the narrator speaks; the server charges for exactly this count. */
export const sourceChars = (source: { chapters: { text: string }[] }) =>
  source.chapters.reduce((n, c) => n + c.text.length, 0);
/** Longest book the narrator accepts. */
export const AUDIO_WORD_LIMIT = 5000;
export const sourceWords = (source: { chapters: { text: string }[] }) =>
  source.chapters.reduce(
    (n, c) => n + c.text.split(/\s+/).filter(Boolean).length,
    0,
  );
/** Price rounded up to 0.0001 USD; the epsilon absorbs float noise in chars * rate. */
/** Must give the same result as the price calculation in the database. */
export const quoteUsd = (chars: number, usdPer10kChars: number) =>
  Math.max(0, Math.ceil(chars * usdPer10kChars - 1e-9)) / 10000;
export type ReaderAccount = {
  id: string;
  username: string;
  displayName: string;
  role: "admin" | "reader";
};
export type ReaderSession = { account: ReaderAccount; expiresAt: string };
export type ReaderNote = {
  id: string;
  bookId: string;
  chapter: number;
  page: number;
  time: number;
  body: string;
  created: number;
  quote?: string;
  segment?: number;
  offset?: number;
  endSegment?: number;
  endOffset?: number;
  kind?: "note" | "highlight";
};
export type CloudItem = {
  key: string;
  value: Record<string, unknown> | null;
  revision: number;
};
export class ReaderApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}
export class ReaderNetworkError extends Error {}
/** Makes the function used for every API request. Web relies on a cookie; mobile passes a token. */
export function readerClient(
  base: string,
  getToken: () => string | null = () => null,
  accountId?: string,
) {
  const request = async <T = any>(
    path: string,
    method = "GET",
    body?: unknown,
  ): Promise<T> => {
    const token = getToken();
    let r: Response;
    try {
      r = await fetch(base + path, {
        method,
        headers: {
          ...(accountId ? { "X-Reader-Account": accountId } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: base.startsWith("/") ? "same-origin" : "omit",
        signal: AbortSignal.timeout(25000),
      });
    } catch {
      throw new ReaderNetworkError(
        "Check your connection. Your changes are kept on this device.",
      );
    }
    let b: any = {};
    try {
      b = await r.json();
    } catch {
      if (r.ok)
        throw new ReaderApiError(
          "The reader returned an invalid response.",
          502,
        );
    }
    if (!r.ok)
      throw new ReaderApiError(
        b.error || "The reader service is unavailable.",
        r.status,
        typeof b.code === "string" ? b.code : undefined,
      );
    return b as T;
  };
  return Object.assign(request, {
    listNarrationEngines: () => request<NarrationCatalog>("/narration/engines"),
    createNarrationJob: (input: {
      bookId: string;
      source: import("./source-package").NormalizedBookSource;
      engine: string;
      voicePreset?: string;
      acceptedUsd?: number;
    }) => request<{ job: NarrationJob }>("/jobs", "POST", input),
    grantCredit: (accountId: string, amountUsd: number) =>
      request<{ creditUsd: number }>(
        `/admin/accounts/${encodeURIComponent(accountId)}/credit`,
        "POST",
        { amountUsd },
      ),
    listNarrationJobs: () =>
      request<{ jobs: NarrationJob[]; capacity?: NarrationCapacity }>("/jobs"),
    getNarrationBundle: (jobId: string) =>
      request<{ url: string }>(`/jobs/${encodeURIComponent(jobId)}/bundle`),
    authConfig: () =>
      request<{
        supabaseUrl: string;
        supabaseAnonKey: string;
        googleEnabled: boolean;
      }>("/auth/config"),
    supabaseLogin: (accessToken: string) =>
      request<ReaderSession>("/auth/supabase", "POST", { accessToken }),
  });
}
export type SyncSnapshot = {
  pending: Record<
    string,
    { value: Record<string, unknown> | null; revision: number }
  >;
  revisions: Record<string, number>;
};
export const syncConflictMessage =
  "A note or bookmark changed on another device. Choose which version to keep.";
/** Per-account durable outbox. Revisions prevent silent overwrites between devices. */
export class ReaderSync {
  private snapshot: SyncSnapshot;
  private closed = false;
  private running: Promise<void> | null = null;
  private queued = false;
  public error = "";
  public conflicts = false;
  /** Notes and bookmarks that changed on both sides and wait for the reader's choice. */
  private held = new Set<string>();
  private remote: ((items: CloudItem[]) => void | Promise<void>) | null = null;
  constructor(
    private api: ReturnType<typeof readerClient>,
    private persist: (snapshot: SyncSnapshot) => void,
    initial: Partial<SyncSnapshot> = {},
    private onError: (message: string, status?: number) => void = () => {},
  ) {
    this.snapshot = {
      pending: initial.pending || {},
      revisions: initial.revisions || {},
    };
  }
  /** Where newer cloud values go when they replace what this device holds. */
  watch(apply: (items: CloudItem[]) => void | Promise<void>) {
    this.remote = apply;
  }
  async start(apply: (items: CloudItem[]) => void | Promise<void>) {
    this.watch(apply);
    const { items } = await this.api<{ items: CloudItem[] }>("/state");
    for (const item of items) this.snapshot.revisions[item.key] = item.revision;
    this.persist(this.snapshot);
    await apply(items.filter((i) => !(i.key in this.snapshot.pending)));
    await this.flush();
  }
  /** Records a change to send later. It is kept even if the app is offline. */
  change(key: string, value: Record<string, unknown> | null) {
    if (this.closed) return;
    if (this.running) this.queued = true;
    this.snapshot.pending[key] = {
      value,
      revision:
        this.snapshot.pending[key]?.revision ??
        this.snapshot.revisions[key] ??
        0,
    };
    this.persist(this.snapshot);
  }
  close() {
    this.closed = true;
  }
  private async cloud() {
    const { items } = await this.api<{ items: CloudItem[] }>("/state");
    return new Map(items.map((i) => [i.key, i]));
  }
  async keepLocalChanges() {
    const cloud = await this.cloud();
    for (const [key, entry] of Object.entries(this.snapshot.pending))
      entry.revision = cloud.get(key)?.revision || 0;
    this.held.clear();
    this.persist(this.snapshot);
    await this.flush();
  }
  /** Drops this device's side of every held conflict and takes the other device's. */
  async takeCloudChanges() {
    const cloud = await this.cloud();
    if (this.closed) return;
    const items = [...this.held].map(
      (key) => cloud.get(key) ?? { key, value: null, revision: 0 },
    );
    await this.remote?.(items);
    for (const item of items) {
      delete this.snapshot.pending[item.key];
      this.snapshot.revisions[item.key] = item.revision;
    }
    this.held.clear();
    this.persist(this.snapshot);
    await this.flush();
  }
  private async send(key: string) {
    const entry = this.snapshot.pending[key];
    const { revision } = await this.api<{ revision: number }>("/state", "PUT", {
      key,
      value: entry.value,
      revision: entry.revision,
    });
    this.snapshot.revisions[key] = revision;
    if (this.snapshot.pending[key] === entry) delete this.snapshot.pending[key];
    else if (this.snapshot.pending[key])
      this.snapshot.pending[key].revision = revision;
    this.persist(this.snapshot);
  }
  /** A reading place has no reason to wait for the reader: the newer one wins. */
  private async settlePlace(key: string) {
    const other = (await this.cloud()).get(key);
    const entry = this.snapshot.pending[key];
    if (this.closed || !entry) return;
    const saved = (value: Record<string, unknown> | null | undefined) =>
      Number(value?.updated) || 0;
    if (!other || saved(entry.value) >= saved(other.value)) {
      entry.revision = other?.revision ?? 0;
      await this.send(key);
      return;
    }
    await this.remote?.([other]);
    delete this.snapshot.pending[key];
    this.snapshot.revisions[key] = other.revision;
    this.persist(this.snapshot);
  }
  /** Sends everything waiting. A 409 means another device saved first. */
  flush(): Promise<void> {
    if (this.closed) return Promise.resolve();
    if (this.running) {
      this.queued = true;
      return this.running;
    }
    let stopped = false;
    const report = (e: unknown) => {
      this.error =
        e instanceof Error ? e.message : "Your changes are waiting to sync.";
      const status = e instanceof ReaderApiError ? e.status : undefined;
      this.onError(this.error, status);
      return status;
    };
    this.running = (async () => {
      this.error = "";
      this.conflicts = false;
      for (const key of Object.keys(this.snapshot.pending)) {
        if (this.closed) break;
        if (this.held.has(key) || !this.snapshot.pending[key]) continue;
        try {
          try {
            await this.send(key);
          } catch (e) {
            if (!(e instanceof ReaderApiError && e.status === 409)) throw e;
            if (key.startsWith("progress.")) await this.settlePlace(key);
            else this.held.add(key);
          }
        } catch (e) {
          // A full account still accepts deletions, so keep going past 413.
          const status = report(e);
          if (status !== 409 && status !== 413) {
            stopped = true;
            break;
          }
        }
      }
      if (this.held.size && !this.closed) {
        this.conflicts = true;
        if (!stopped) report(new ReaderApiError(syncConflictMessage, 409));
      }
    })().finally(() => {
      this.running = null;
      const again = this.queued;
      this.queued = false;
      if (again && !this.closed && !stopped) return this.flush();
    });
    return this.running;
  }
}
