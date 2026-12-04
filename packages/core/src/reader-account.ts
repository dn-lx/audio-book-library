export type NarrationJob = {
  id: string; bookId: string; title: string; author: string;
  engine: string; voicePreset?: string;
  status: "queued" | "synthesizing" | "aligning" | "packaging" | "ready" | "failed";
  progressPct: number; currentChapter: string; workerKind?: string; error?: string;
  charCount: number; quotedUsd: number; chargedUsd: number; engineUsed?: string;
  createdAt: string; updatedAt: string;
};
export type NarrationCapacity = { limit: number; free: number };
/** Job errors written for readers. Anything else is raw worker output and stays in the database. */
const readerNarrationErrors = [
  "No audio generator picked this book up. Please try again.",
  "The audio generator stopped responding. Please try again.",
  "This voice is not available. Choose another voice. Your book is saved.",
  "Qwen-Audio 3.1 Plus is not available right now. Choose another voice engine. Your book is saved.",
  "Audio generation failed. Please try again.",
];
export const narrationFailureMessage = (error?: string | null) =>
  error && readerNarrationErrors.includes(error) ? error : "Audio generation failed. Please try again.";
export type NarrationEngine = {
  id: string; label: string; voices: { id: string; label: string }[];
  usdPer10kChars: number; textDestination: string;
};
export type NarrationCatalog = { engines: NarrationEngine[]; creditUsd: number; free: boolean };
/** Characters the narrator speaks; the server charges for exactly this count. */
export const sourceChars = (source: { chapters: { text: string }[] }) =>
  source.chapters.reduce((n, c) => n + c.text.length, 0);
/** Price rounded up to 0.0001 USD; the epsilon absorbs float noise in chars * rate. */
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
    createNarrationJob: (input: { bookId: string; source: import("./source-package").NormalizedBookSource; engine: string; voicePreset?: string; acceptedUsd?: number }) => request<{ job: NarrationJob }>("/jobs", "POST", input),
    grantCredit: (accountId: string, amountUsd: number) => request<{ creditUsd: number }>(`/admin/accounts/${encodeURIComponent(accountId)}/credit`, "POST", { amountUsd }),
    listNarrationJobs: () => request<{ jobs: NarrationJob[]; capacity?: NarrationCapacity }>("/jobs"),
    getNarrationBundle: (jobId: string) => request<{ url: string }>(`/jobs/${encodeURIComponent(jobId)}/bundle`),
    authConfig: () => request<{ supabaseUrl: string; supabaseAnonKey: string; googleEnabled: boolean }>("/auth/config"),
    supabaseLogin: (accessToken: string) => request<ReaderSession>("/auth/supabase", "POST", { accessToken }),
  });
}
export type SyncSnapshot = {
  pending: Record<
    string,
    { value: Record<string, unknown> | null; revision: number }
  >;
  revisions: Record<string, number>;
};
/** Per-account durable outbox. Revisions prevent silent overwrites between devices. */
export class ReaderSync {
  private snapshot: SyncSnapshot;
  private closed = false;
  private running: Promise<void> | null = null;
  private queued = false;
  public error = "";
  public conflicts = false;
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
  async start(apply: (items: CloudItem[]) => void | Promise<void>) {
    const { items } = await this.api<{ items: CloudItem[] }>("/state");
    for (const item of items) this.snapshot.revisions[item.key] = item.revision;
    this.persist(this.snapshot);
    await apply(items.filter((i) => !(i.key in this.snapshot.pending)));
    await this.flush();
  }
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
  async keepLocalChanges() {
    const { items } = await this.api<{ items: CloudItem[] }>("/state");
    const versions = new Map(items.map((i) => [i.key, i.revision]));
    for (const [key, entry] of Object.entries(this.snapshot.pending))
      entry.revision = versions.get(key) || 0;
    this.persist(this.snapshot);
    await this.flush();
  }
  flush(): Promise<void> {
    if (this.closed) return Promise.resolve();
    if (this.running) {
      this.queued = true;
      return this.running;
    }
    this.running = (async () => {
      this.error = "";
      this.conflicts = false;
      for (const [key, entry] of Object.entries(this.snapshot.pending)) {
        if (this.closed) break;
        try {
          const { revision } = await this.api<{ revision: number }>(
            "/state",
            "PUT",
            { key, value: entry.value, revision: entry.revision },
          );
          this.snapshot.revisions[key] = revision;
          if (
            this.snapshot.pending[key] &&
            this.snapshot.pending[key] !== entry
          )
            this.snapshot.pending[key].revision = revision;
          if (this.snapshot.pending[key] === entry)
            delete this.snapshot.pending[key];
          this.persist(this.snapshot);
        } catch (e) {
          this.error =
            e instanceof Error
              ? e.message
              : "Your changes are waiting to sync.";
          const status = e instanceof ReaderApiError ? e.status : undefined;
          if (status === 409) this.conflicts = true;
          this.onError(this.error, status);
          if (status !== 409) break;
        }
      }
    })().finally(() => {
      this.running = null;
      const again = this.queued;
      this.queued = false;
      if (again && !this.closed && !this.error) return this.flush();
    });
    return this.running;
  }
}
