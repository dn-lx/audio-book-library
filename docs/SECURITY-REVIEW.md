# Security review — initial Pagechime implementation

Reviewed 2026-10-23 by an independent read-only agent under AGENTS.md. Findings were repaired: imported-book availability during library/network failure; manual page/bookmark persistence; partial offline download cleanup; native import persistence/cleanup; PDF error recovery; legacy WebKit PDF compatibility; native per-source player identity and asynchronous generation guards; schema validation before rendering.

No application secrets are committed or embedded in clients. The initial release had no backend; REQ-007 adds the isolated account API described below. No payment flow, analytics or microphone requirement. The full book is restricted to ignored private build inputs and owner-private hosting. Imports use parsed PDF/text data, never injected HTML. Cached downloads reject redirects/HTML login pages. Native PDF WebView permits only its synthetic local document and blob worker URLs.

## Open tooling advisory — REQ-005

Update 2026-12-04: patched releases now exist, so the lockfile moved to node-forge 1.4.4 (the originally tracked [GHSA-86w9-cpqp-85rv](https://github.com/advisories/GHSA-86w9-cpqp-85rv)), cross-spawn 7.1.2 and ws 8.23.1 / 7.5.14. No package manifest changed.

Full-monorepo `npm audit --omit=dev --audit-level=high` still fails on one high advisory: [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), zod <4.6.6, via `@expo/cli` up to 58.1.17 (the audit also lists five moderate nodes). Newer Expo CLI releases that clear it belong to the Expo SDK 58.1 line, where `expo install --check` also expects expo ~58.1.1 and react-native 0.88.1. That native runtime upgrade needs its own change and device verification. No audit suppression or forced override is introduced.

The earlier reachability review covered only the node-forge advisory (Expo CLI certificate/signature utilities); the zod advisory has not had a separate reachability review. This app does not configure Expo Updates, an EAS project ID or signed OTA manifests.

The **blocking web release audit** is `npm audit --workspace @pagechime/web --workspace @pagechime/core --omit=dev --audit-level=high` and returns zero vulnerabilities. CI additionally runs the full tooling audit as a clearly named, non-blocking diagnostic job; it remains failing and visible until the Expo upgrade. The whole repository is not claimed audit-clean.

Recheck with the Expo SDK 58.1 upgrade, and before any signed native, app-store or Expo OTA delivery. REQ-005 remains open. Real-device, signing and OTA verification are outside the completed initial export evidence.

## Custom reader accounts — REQ-007

Independent review confirmed the final schema, custom authentication and client boundaries after repairing revocation races, null input/pagination, offline worker restarts, expiry and logout retry/storage failures, stale async callbacks and delayed cookie clearing. The payload/retention migration was separately cleared before application. Actual SQL and public hosted denied-path checks passed; account/browser/native export evidence and hosted limits are recorded in [reader account setup](READER-ACCOUNTS.md). The tables intentionally deny all anon/authenticated grants; service-role-only API calls derive ownership from verified opaque sessions. No Supabase Auth user is required. Netlify routing and successful hosted account flows must be checked after deployment; source/fixture checks do not establish those runtime outcomes.

A reviewed Gitleaks false positive matched the public Supabase function resource UUID in historical commit27f8632, Current Handoff line20. `.gitleaksignore` names exactly that commit/file/rule/line fingerprint, with its rationale; no scan rule or path is disabled. The UUID identifies a resource and grants no access. Rerun the identical8.24.3 history scan after this repair.
