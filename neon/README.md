# PageChime on Neon (branch `db-migration`, test only)

Neon project `audiobook-library` (`crimson-sound-85785877`), branch `db-migration`.

## What moved

- Reader API (`/api/reader/*`): runs as a Netlify function on Neon (`server/neon-database.ts`).
- Email and Google sign-in: Neon Auth, through `/neon-auth/*`.
- Database functions and the refund trigger: `functions.sql` (includes the 2026-12-07 parallel-jobs rules).

## Needed once

Add `DATABASE_URL` (Neon branch `db-migration`, pooled) as a Netlify environment variable for the
`db-migration` branch only, with the Functions scope. Then redeploy. Without it, sign-in and
syncing answer "temporarily unavailable"; guest reading still works.

## Signing in

- "Use username" works with the copied username and password.
- Email sign-in needs a new account on the test site. `link-user.sql` then connects the old reader account.

## Not moved

- Audio generation: no worker is connected. A requested job stays queued and fails after 30 minutes.
- Shared library: catalog and files still come from Supabase; publishing books does not work from here.
- Finished audio bundle downloads (Supabase Storage).
- Mobile app: still uses Supabase.
