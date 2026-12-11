/**
 * Translates the `Database` calls of reader-api.ts into SQL.
 * Used by netlify/functions/reader.ts. Table and column names are checked and
 * values are sent separately, so user input can never become SQL.
 */
/** The reader API's database, on Neon Postgres. Server only. */
import { neon } from "@neondatabase/serverless";
import { DatabaseFailure, type Database } from "./reader-api.ts";

type Query = (text: string, params: unknown[]) => Promise<Record<string, unknown>[]>;

const name = (value: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(value)) throw new Error("Invalid database name");
  return `"${value}"`;
};
const param = (value: unknown) =>
  value !== null && typeof value === "object" ? JSON.stringify(value) : value;
const order = (table: string) =>
  table === "book_reader_state" ? "key"
    : table === "book_reader_accounts" || table === "narration_engines" ? "id"
      : table === "book_narration_jobs" ? "created_at" : "token_hash";

export function neonDatabase(url: string | undefined, query?: Query): Database {
  async function run(text: string, params: unknown[]) {
    try {
      if (!query) {
        if (!url) throw new Error("DATABASE_URL is not set");
        const sql = neon(url);
        query = (t, p) => sql.query(t, p) as Promise<Record<string, unknown>[]>;
      }
      return await query(text, params);
    } catch (error) {
      const code = (error as { code?: unknown }).code;
      throw new DatabaseFailure(typeof code === "string" ? code : "unknown");
    }
  }
  const where = (filters: Record<string, string>, params: unknown[]) => {
    const parts = Object.entries(filters).map(([k, v]) => `${name(k)} = $${params.push(v)}`);
    return parts.length ? ` where ${parts.join(" and ")}` : "";
  };
  // An unfiltered write would touch every row.
  const required = (filters: Record<string, string>) => {
    if (!Object.keys(filters).length) throw new Error("A filter is required");
    return filters;
  };
  return {
    read: async <T>(table: string, filters: Record<string, string> = {}, select = "*") => {
      const params: unknown[] = [];
      const columns = select === "*" ? "*" : select.split(",").map(name).join(",");
      // to_jsonb keeps timestamps as exact strings, like the REST API did.
      const rows = await run(
        `select to_jsonb(t) as row from (select ${columns} from public.${name(table)}${where(filters, params)} order by ${name(order(table))}) t`,
        params,
      );
      return rows.map((r) => r.row as T);
    },
    insert: async (table, value) => {
      const keys = Object.keys(value);
      await run(
        `insert into public.${name(table)} (${keys.map(name).join(",")}) values (${keys.map((_, i) => `$${i + 1}`).join(",")})`,
        keys.map((k) => param(value[k])),
      );
    },
    update: async (table, filters, value) => {
      const params: unknown[] = [];
      const set = Object.entries(value).map(([k, v]) => `${name(k)} = $${params.push(param(v))}`);
      const rows = await run(
        `update public.${name(table)} set ${set.join(",")}${where(required(filters), params)} returning 1 as ok`,
        params,
      );
      return rows.length > 0;
    },
    remove: async (table, filters) => {
      const params: unknown[] = [];
      await run(`delete from public.${name(table)}${where(required(filters), params)}`, params);
    },
    rpc: async <T>(fn: string, args: Record<string, unknown>) => {
      const params: unknown[] = [];
      const named = Object.entries(args).map(([k, v]) => `${name(k)} => $${params.push(param(v))}`);
      const [row] = await run(`select public.${name(fn)}(${named.join(",")}) as result`, params);
      return (row?.result ?? null) as T;
    },
  };
}
