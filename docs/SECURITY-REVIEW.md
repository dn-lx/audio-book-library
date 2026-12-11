# Security review — initial Pagechime implementation

Reviewed 2026-10-23 by an independent read-only agent under AGENTS.md. Findings were repaired: imported-book availability during library/network failure; manual page/bookmark persistence; partial offline download cleanup; native import persistence/cleanup; PDF error recovery; legacy WebKit PDF compatibility; native per-source player identity and asynchronous generation guards; schema validation before rendering.

No application secrets are committed or embedded in clients. The initial release had no backend; REQ-007 adds the isolated account API described below. No payment flow, analytics or microphone requirement. The full book is restricted to ignored private build inputs and owner-private hosting. Imports use parsed PDF/text data, never injected HTML. Cached downloads reject redirects/HTML login pages. Native PDF WebView permits only its synthetic local document and blob worker URLs.

## Native tooling advisories — REQ-005

Update 2026-12-04 (Expo SDK 58.1 upgrade): `apps/mobile` moved to expo ~58.1.1 and react-native 0.88.1, with the matching expo module and safe-area-context bumps that `expo install --check` expects. `@expo/cli` is now 58.1.23 and no longer installs zod, so [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) is gone from the lockfile. The patched node-forge 1.4.4 (originally tracked [GHSA-86w9-cpqp-85rv](https://github.com/advisories/GHSA-86w9-cpqp-85rv)), cross-spawn 7.1.2 and ws 8.23.1 / 7.5.14 remain. No audit suppression or override was introduced.

Both audits exit 0: the full-monorepo `npm audit --omit=dev --audit-level=high` and the **blocking web release audit** `npm audit --workspace @audio-book-library/web --workspace @audio-book-library/core --omit=dev --audit-level=high` (zero vulnerabilities).

The repository is not audit-clean below the high threshold. The full audit still lists three moderate nodes from one package: minimatch ([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4)), reached through `@expo/fingerprint` and therefore `expo`. npm's only offered fix is a forced downgrade to expo 52, which was not applied. These two advisories have not had a reachability review.

Lockfile review for this upgrade: packages resolve from the public npm registry or local workspaces; no package newly declares an install script; the one transitive major bump is regjsparser 0.13 → 1.0; React Native's CLI plugin now carries its own metro 0.87.3 beside Expo's metro 0.88.1.

CI keeps the full tooling audit as a separately named, non-blocking job. This app does not configure Expo Updates, an EAS project ID or signed OTA manifests.

This was a dependency and export review, not a native release review. Renewed dependency/security review and real-device verification are still required before any signed native, app-store or Expo OTA delivery, so REQ-005 remains open. No device, emulator, signed build or OTA run covers this upgrade.

## Custom reader accounts — REQ-007

Independent review confirmed the final schema, custom authentication and client boundaries after repairing revocation races, null input/pagination, offline worker restarts, expiry and logout retry/storage failures, stale async callbacks and delayed cookie clearing. The payload/retention migration was separately cleared before application. Actual SQL and public hosted denied-path checks passed; account/browser/native export evidence and hosted limits are recorded in [reader account setup](READER-ACCOUNTS.md). The tables intentionally deny all anon/authenticated grants; service-role-only API calls derive ownership from verified opaque sessions. No Supabase Auth user is required. Netlify routing and successful hosted account flows must be checked after deployment; source/fixture checks do not establish those runtime outcomes.

A reviewed Gitleaks false positive matched the public Supabase function resource UUID in historical commit27f8632, Current Handoff line20. `.gitleaksignore` names exactly that commit/file/rule/line fingerprint, with its rationale; no scan rule or path is disabled. The UUID identifies a resource and grants no access. Rerun the identical8.24.3 history scan after this repair.
