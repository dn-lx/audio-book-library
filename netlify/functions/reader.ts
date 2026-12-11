/**
 * Answers /api/reader/* by connecting server/reader-api.ts to the database.
 * No audio worker or file storage is configured here, so those features are off.
 */
// The reader API runs here, on Neon. DATABASE_URL is a Netlify secret.
import { createRemoteJWKSet, jwtVerify } from "jose";
import { AUTH_URL } from "../lib/neon";
import { neonDatabase } from "../../server/neon-database";
import { createReaderApi } from "../../server/reader-api";
import { proxyReader } from "../../server/web-boundary";

const keys = createRemoteJWKSet(new URL(`${AUTH_URL}/.well-known/jwks.json`));
const url = process.env.DATABASE_URL;
const api = createReaderApi(neonDatabase(url), url ?? "unconfigured", {
  // These two only tell the browser that email and Google sign-in are available.
  supabaseUrl: AUTH_URL,
  supabaseAnonKey: "neon-auth",
  verifySupabaseUser: async (token) => {
    try {
      const { payload } = await jwtVerify(token, keys);
      if (typeof payload.sub !== "string" || payload.role !== "authenticated") return null;
      return {
        id: payload.sub,
        email: typeof payload.email === "string" ? payload.email : undefined,
        user_metadata: { name: typeof payload.name === "string" ? payload.name : undefined },
      };
    } catch {
      return null;
    }
  },
});

export default (request: Request, context: { ip: string }) =>
  proxyReader(request, context.ip, (input, init) => api(new Request(input, init), context.ip));
export const config = { path: "/api/reader/*" };
