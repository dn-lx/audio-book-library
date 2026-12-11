/**
 * The server's brain: accounts, sign-in, sessions, sync, audio jobs and admin tools.
 * It does not know which database it uses; a `Database` object is passed in.
 * Used by netlify/functions/reader.ts (web, Neon) and supabase/functions (mobile).
 * Helpers live in server/reader/.
 */
import type { SupabaseUser, ReaderAuthConfig } from "./reader/auth-config.ts";
import { type Database } from "./reader/database.ts";
import { json, Failure } from "./reader/http.ts";
import { handleAdminRoutes } from "./reader/admin-routes.ts";
import { handleAccountRoutes } from "./reader/account-routes.ts";
import { handleJobRoutes } from "./reader/job-routes.ts";
import { handleWorkerRoutes } from "./reader/worker-routes.ts";
import { handleSignInRoutes } from "./reader/sign-in-routes.ts";
import { createRequestGuards } from "./reader/request-guards.ts";

export { type Database } from "./reader/database.ts";
export { type Account } from "./reader/database.ts";
export { token } from "./reader/secrets.ts";
export { digest } from "./reader/secrets.ts";
export { passwordHash } from "./reader/secrets.ts";
export { passwordMatches } from "./reader/secrets.ts";
export { addressKey } from "./reader/http.ts";
export { DatabaseFailure } from "./reader/database.ts";
export { json } from "./reader/http.ts";
export { restDatabase } from "./reader/database.ts";

export type { SupabaseUser, ReaderAuthConfig };

/** Returns one function that takes a web request and returns the answer. All routes are inside. */
export function createReaderApi(
  db: Database,
  pepper: string,
  config: ReaderAuthConfig = {},
) {
  const { rate, session, authenticate, capacity, dispatch, allow } =
    createRequestGuards({ db, config, pepper });
  return async (req: Request, ip = "unknown") => {
    try {
      const path =
        new URL(req.url).pathname
          .replace(/^.*\/book-reader-api/, "")
          .replace(/^\/api\/reader/, "") || "/me";
      // Native has no CORS; web uses its same-origin BFF.
      if (req.method === "OPTIONS") return new Response(null, { status: 405 });
      const handleSignInRoutesReply = await handleSignInRoutes({
        path,
        req,
        config,
        rate,
        ip,
        db,
        session,
      });
      if (handleSignInRoutesReply) return handleSignInRoutesReply;
      const handleWorkerRoutesReply = await handleWorkerRoutes({
        path,
        req,
        config,
        db,
      });
      if (handleWorkerRoutesReply) return handleWorkerRoutesReply;
      const { account: a, hash, expiresAt } = await authenticate(req);
      const handleJobRoutesReply = await handleJobRoutes({
        path,
        req,
        a,
        db,
        capacity,
        dispatch,
        config,
      });
      if (handleJobRoutesReply) return handleJobRoutesReply;
      const handleAccountRoutesReply = await handleAccountRoutes({
        path,
        req,
        a,
        expiresAt,
        db,
        hash,
        allow,
      });
      if (handleAccountRoutesReply) return handleAccountRoutesReply;
      const handleAdminRoutesReply = await handleAdminRoutes({
        path,
        a,
        req,
        db,
      });
      if (handleAdminRoutesReply) return handleAdminRoutesReply;
      return json({ error: "This address was not found." }, 404);
    } catch (e) {
      if (e instanceof Failure) return json({ error: e.message }, e.status);
      if (e instanceof SyntaxError)
        return json({ error: "Invalid request." }, 400);
      return json(
        { error: "The reader service is temporarily unavailable." },
        503,
      );
    }
  };
}
