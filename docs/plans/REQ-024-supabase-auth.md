# REQ-024 Supabase sign-in bridge

- Outcome: authenticate web users with Supabase email/password or Google, issue existing reader sessions, retain legacy accounts and data isolation.
- Current boundary: server verifies opaque reader sessions and proxies web cookies; browser-only storage is scoped to the reader account ID.
- Order: apply additive migration before deploying function; configure public URL/key and Google redirect/provider; then deploy web/proxy. No external changes made here.
- Supabase user IDs are the sole link; do not merge legacy accounts by email. New identities receive reader role only. Existing disabled accounts stay disabled.
- Rollback: restore prior web/function versions while preserving added columns and accounts. Supabase-only accounts require the new function for login; dropping columns would destroy identity links.
- Verify invalid and valid tokens, disabled accounts, session and cookie issuance, legacy and ownership tests; render desktop/mobile flows and check callbacks, errors, focus and network. Review security independently; check build and fresh budget. No analytics changes.
- Open: hosted provider configuration, redirect allowlist, migration and real email/Google behavior are unverified.
