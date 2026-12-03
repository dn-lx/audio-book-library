# Current Handoff

Book-specific content and setup were removed from develop; the prior setup is preserved on legacy/manifestation. No external catalog or deployment was changed. Local asset preparation is blocked by esbuild access denial; Windows tests encounter symlink privilege and Python fcntl limitations. Complete verification in a suitable environment. Production promotion remains owner-controlled.

Ingestion layer added locally on develop (REQ-022); TypeScript and Python Meditations tests and typechecking passed. Further representative PDF/OCR and network format verification remains pending. The prior book-specific removal verification is also unfinished. No external writes or deployment occurred.

Colab narration pipeline added locally; unit tests exercise packaging and UTF-16 cue mapping. Colab model installation, voice auditions, acoustic alignment, and import playback remain unverified. The current reader requires extracting the ZIP and supplying a PDF, audio and timing JSON separately.

REQ-023 implementation is uncommitted on develop. Text/Colab import, reader changes and targeted unit tests are present; typecheck and 13 targeted tests pass. Asset preparation fails with esbuild access denial; build, budget and rendered desktop/mobile verification remain pending. No external writes or deployment occurred.

Supabase sign-in bridge (REQ-024) is uncommitted on develop. Typecheck and 19 API tests pass; build is blocked by esbuild ancestor-directory access denial. Verify rendered OAuth/email and legacy flows, independent security review, migration and clean build/budget before delivery. No database or external configuration was changed. Existing legacy accounts are not linked by email. See docs/plans/REQ-024-supabase-auth.md and SUPABASE-AUTH-OUTPUT.md.

Audio generation limits (REQ-025) are on develop: web changes ship with the Netlify branch deploy; the migration `20261203000000_narration_job_limits.sql`, the `book-reader-api` Edge Function and the Modal app are not deployed. Deploy order: Modal, migration, Edge Function, each with owner authorization. Related external writes made earlier on 2026-12-03 with owner authorization: stored PageChime audio recordings deleted from Supabase, a Cloudflare R2 bucket `pagechime-media` and its API token created, four R2 secrets saved in Supabase, and the owner's Supabase sign-in linked to the admin reader account. R2 is not used by the code yet.

Optional hosted voice (REQ-026): the worker can use Alibaba `qwen-audio-3.1-tts-plus` when `DASHSCOPE_API_KEY` and `ALIBABA_TTS_BASE_URL` (optional `ALIBABA_TTS_VOICE`, default `longanhuan_v3.1`) are in the Modal secret `pagechime-narrator`. Not deployed, no key set, never run against the real API; English quality of the voice is unconfirmed. Before activating: owner creates the key and saves the secret, add a notice that book text is sent to Alibaba, test one short chapter, then deploy Modal with owner authorization.

<!-- AGENT_TASK_STATE_START -->
{"task_id":"supabase-auth-bridge","repository":"dn-lx/pagechime","base":"develop","branch":"develop","pr":null,"status":"testing","last_verified_sha":null,"next_step":"Resolve build access; independently review security and verify migration and rendered sign-in flows.","updated_at":"2026-12-02T00:00:00.000Z"}
<!-- AGENT_TASK_STATE_END -->

Web UI simplification is uncommitted on develop; requested Node suite passed (32 tests). Typecheck remains pending; local dev asset preparation is blocked by esbuild ancestor-directory access denial, so rendered desktop/mobile verification remains pending. See UI-SIMPLIFICATION-OUTPUT.md. No deployment occurred.

Narration job backend (Step 2) is uncommitted on develop. The migration is local only; worker deployment, storage signing against Supabase, and an independent security review remain pending. See NARRATION-JOBS-OUTPUT.md. No external writes occurred.

Narration progress UI and local bundle attachment are uncommitted on develop. Typecheck passes; build is blocked by esbuild directory access denial. Budget checked an existing export only. Browser host unavailable; rendered flows and attachment/retry regressions remain unverified. See NARRATION-PROGRESS-OUTPUT.md. No deployment or external writes occurred.

Web UI modernization is in progress on develop. The compact shell and four-step wizard are implemented but need rendered desktop/mobile verification and remaining polish; asset preparation fails with esbuild directory access denial. See UI-MODERNIZATION-OUTPUT.md. No deployment occurred.

Reader control restoration is uncommitted on develop. Requested 33-test Node suite passed. Typecheck did not complete in this environment; the dev server is blocked by esbuild ancestor-directory access denial, so rendered desktop/mobile verification and the generate-audio interaction remain pending. No deployment or external writes occurred. See UI-CONTROLS-OUTPUT.md.
