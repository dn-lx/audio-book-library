// The database the reader API talks to, and its Supabase REST version.

/** This module runs only on the server. */
export interface Database {
  read<T = Record<string, unknown>>(
    table: string,
    filters?: Record<string, string>,
    select?: string,
  ): Promise<T[]>;
  insert(table: string, value: Record<string, unknown>): Promise<void>;
  update(
    table: string,
    filters: Record<string, string>,
    value: Record<string, unknown>,
  ): Promise<boolean>;
  remove(table: string, filters: Record<string, string>): Promise<void>;
  rpc<T>(name: string, args: Record<string, unknown>): Promise<T>;
}

export type Account = {
  id: string;
  username: string;
  display_name: string;
  role: "admin" | "reader";
  active: boolean;
  password_hash: string | null;
  session_version: number;
};

export const clean = (a: Account) => ({
  id: a.id,
  username: a.username,
  displayName: a.display_name,
  role: a.role,
});

export class DatabaseFailure extends Error {
  constructor(public code: string) {
    super("Database request failed");
  }
}

/** The Supabase version of `Database`. The web app uses neon-database.ts instead. */
export function restDatabase(url: string, secret: string): Database {
  async function call(
    path: string,
    method = "GET",
    body?: unknown,
    representation = false,
  ) {
    const response = await fetch(`${url}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: secret,
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
        Prefer: representation ? "return=representation" : "return=minimal",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new DatabaseFailure(
        typeof error.code === "string" ? error.code : "unknown",
      );
    }
    return response.status === 204 ||
      response.headers.get("content-length") === "0"
      ? null
      : JSON.parse((await response.text()) || "null");
  }
  const query = (f: Record<string, string> = {}) =>
    new URLSearchParams(
      Object.fromEntries(Object.entries(f).map(([k, v]) => [k, `eq.${v}`])),
    );
  return {
    read: async <T>(table: string, f = {}, select = "*") => {
      const rows: T[] = [];
      const q = query(f);
      q.set("select", select);
      q.set("limit", "500");
      q.set(
        "order",
        table === "book_reader_state"
          ? "key"
          : table === "book_reader_accounts"
            ? "id"
            : table === "book_narration_jobs"
              ? "created_at"
              : table === "narration_engines"
                ? "id"
                : "token_hash",
      );
      for (;;) {
        q.set("offset", String(rows.length));
        const response = await fetch(`${url}/rest/v1/${table}?${q}`, {
          headers: {
            apikey: secret,
            Authorization: `Bearer ${secret}`,
            Prefer: "count=exact",
          },
          signal: AbortSignal.timeout(12000),
        });
        if (!response.ok) throw new Error("Database request failed");
        const total = Number(
          response.headers.get("content-range")?.split("/")[1],
        );
        const page = (await response.json()) as T[];
        if (!Number.isFinite(total) || !Array.isArray(page))
          throw new Error("Incomplete database response");
        rows.push(...page);
        if (rows.length >= total) return rows;
        if (!page.length) throw new Error("Incomplete database response");
      }
    },
    insert: async (t, v) => {
      await call(t, "POST", v);
    },
    update: async (t, f, v) => {
      const rows = await call(`${t}?${query(f)}`, "PATCH", v, true);
      return Array.isArray(rows) && rows.length > 0;
    },
    remove: async (t, f) => {
      await call(`${t}?${query(f)}`, "DELETE");
    },
    rpc: async <T>(n: string, a: Record<string, unknown>) =>
      (await call(`rpc/${n}`, "POST", a)) as T,
  };
}
