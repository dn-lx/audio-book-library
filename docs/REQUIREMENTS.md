# Pagechime requirements

Accepted scope: Next.js website and Expo React Native app, based on Agent Project Starter. Updated 2026-10-28.

## [ ] REQ-029 - Simplify web book setup and explain how PageChime works
- Review title, author, cover and voice before saving or creating audio. Keep voice choices and progress readable, and pause and hide playback when returning to the shelf.
- Provide a themeable About page reachable from sign-in and the shelf, with narration destinations, device and cloud storage, and an accessible database table.
- Verify the three wizard sources, cover persistence, provider-neutral narration UI, reader-only playback, and zero About page overflow or automated WCAG 2.1 AA violations at 390 and 1440 pixels.

## [x] REQ-028 - Switchable web themes
- Open Shelf is the default web look; Reading Room and Night Studio can be chosen from a Themes button and are remembered per device.
- Acceptance: all themes keep the same features, with desktop and phone browser checks, accessibility audit and theme persistence tests (`tests/e2e/themes.spec.ts`). The mobile app redesign is not included.

## [ ] REQ-026 - Hosted Qwen-Audio narration voice
- Offer Qwen-Audio Plus first. Use Alibaba's `qwen-audio-3.1-tts-plus` when configured and regenerate the whole narration on Modal Qwen after a configuration or synthesis failure. Stop when the job closes, preserve the quoted charge, and use voice names and provider-neutral errors for readers.
- Disclose both text destinations on the About page and verify the hosted voice and fallback with a short chapter, including English quality, word timing and cost. Deploy Modal only with owner authorization.

## [ ] REQ-025 - Limit and protect audio generation
- Allow up to 50 active narration jobs with at most 45 reader jobs. Each reader can run five jobs at once and start up to ten non-failed jobs or fifteen total attempts per 24 hours. Block simultaneous duplicates for the same account, book and voice. Keep the 5,000-word limit, generation eligibility, stalled-job sweep, worker authorization, capacity display and book covers.
- Verify the migration on PostgreSQL, deploy with owner authorization, and check the screens on desktop and mobile.

## [ ] REQ-024 ? Supabase sign-in bridge
- Support Supabase email/password and Google sign-in while retaining legacy reader sign-in and account-scoped storage.
- Verify migration, token validation and revocation boundaries, account reuse, browser flows and desktop/mobile behavior; deploy only with owner authorization.
- Local implementation and API tests are present; build, browser verification and independent security review remain pending. Existing legacy accounts are not automatically linked by email.

## [ ] REQ-023 - Import text, Markdown and PDFs on the web
- Import GitHub Markdown, pasted or uploaded text, or a PDF through the four-step wizard. PDFs retain their original pages and support clean text and narration when selectable text is available.
- Verify storage, validation, browser import and reader behavior on desktop and mobile, build and budget.

## [ ] REQ-022 ? Normalize multi-source book text
- Provide the versioned source contract and Markdown parsing in shared core, plus CLI ingestion for GitHub, PDF, photos, EPUB, web and text with optional OCR and voice preferences.
- Verify source normalization and malformed inputs, CLI output, and representative inputs for each format, including missing OCR dependencies. TypeScript and Python ingestion tests and workspace typechecking pass; broader format and OCR verification remains pending.

## [x] REQ-021 — Use the desktop reading space
- Let the text page grow into the available desktop window height while keeping a comfortable line width and accessible reading, edition and playback controls.
- Keep all words through page turns and preserve reading anchors through window resizing. Short windows retain scrolling access to the footer.
- Verify tall and ordinary desktop windows, short windows, the phone reader, source checks, the web budget and develop delivery.
- Verified runtime fdf1b721, ready develop deploy 6aee9ddbf8b572cb6933d418, 62 Node and 48 reader cases. The tall-window regression preserves all chapter text. Hosted private-book testing requires team sign-in.

## [x] REQ-020 — Full-window phone reader and compact controls
- Open books in a full-window reader on phones. Keep the layout active across browser suspension and resumption, chapter changes and voice changes. Keep the mobile library menu and Exit accessible. Desktop keeps manual browser fullscreen.
- Give the reading surface more room through a compact heading, toolbar and player. Keep page turns, text/PDF switching, playback controls and appearance accessible.
- Replace the toolbar headset with a labeled Voice picker. Keep audio-follow available in the Voice menu and retain the current passage when switching voices.
- Acceptance includes mobile and desktop browser regressions, measured reading space, touch targets, accessibility and develop deployment.
- Verified on develop runtime c025fc61 and Netlify deploy 6aee58c5d3354137e966dc0b. Chromium freeze/resume passed. Physical lock and hosted private-book testing remain separate.

## [ ] REQ-019 — Reusable book format and admin shared-library uploads
- The owner creates each book's PDFs and narration, then publishes it to the shared library from the website, including on Android. The owner approved promotion of verified publishing and playback changes from develop to main for 0.3.0.
- Support multiple PDF editions with individual page counts, ordered audio tracks, optional cover and a reusable versioned book description. Read page counts/durations from supplied files. Keep ordinary untimed uploads in manual-PDF mode.
- Only an authenticated admin may prepare, upload, verify or publish. Drafts stay hidden; every file must match its declared digest/type/size before atomic publication. Credentials remain server-only; storage remains private and capacity bounded.
- Readers and guests see published books across devices; distinguish service failure from an empty catalog.
- Acceptance: security/negative paths, retries, publication isolation, fresh-reader catalog/audio/ranges/PDF editions, desktop/mobile visual verification, source checks, budget and hosted evidence.
- Plan: docs/plans/REQ-019-shared-book-upload.md; format/workflow: docs/SHARED-BOOK-FORMAT.md.

## [ ] REQ-018 — Retired book-specific work
- Preserved on legacy/manifestation; excluded from develop.

## [x] REQ-017 — Preserve ebook location through playback and voice navigation
- Playback chapter navigation, cross-chapter seeks and automatic advancement bring the ebook to the corresponding narration location, including after manual browsing. Ordinary same-chapter play/pause leaves detached reading intact.
- Switching narration preserves the currently visible source-text position across different passage/chapter layouts and ignores stale target-voice reading history; use real timestamps only.
- Preserve saved reading places, view/follow preferences, independent voice annotations and account/guest boundaries. Verify desktop/mobile regressions and develop-only delivery.
- Plan: docs/plans/REQ-017-reader-narration-position.md. Completed on develop source ef3878f6:51 tests,80 browser passes/4 private skips, web/mobile exports and CI40183409963. Live-browser verification remains behind Netlify team sign-in.

## [ ] REQ-016 — Retired book-specific work
- Preserved on legacy/manifestation; excluded from develop.

## [x] REQ-015 — Free voice auditions delivered only to the owner
- Generate the same original short English passage locally with Qwen3-TTS, Chatterbox and Piper; keep the existing Kokoro recording unchanged. No paid service, Google requests, private book text or human voice cloning.
- Deliver the three short audio files directly to the owner. Latest instruction: do not add sample clips to the website; upload only after a full recording is created.
- Retain model/revision/licence/generation provenance and durable downloadable samples. A sample does not constitute full-book narration or word timings.
- Completed2026-10-25: three MP3s saved and delivered, all decode and have no clipped raw samples. Qwen/Chatterbox automated transcripts match; Piper has one article-word ambiguity. Reproduction and exact provenance: docs/plans/REQ-015-free-voice-auditions.md. No app/runtime change or sample publication.

## [ ] REQ-014 — Dismissible settings and reliable overlays
- Appearance settings have a visible Close and Done action, outside-tap/Escape dismissal, contained keyboard focus and focus return; changes remain applied and narration/reading place are preserved.
- Keep close controls reachable on short/narrow screens and in fullscreen. A gesture that begins inside a dialog, or a tap on its padding, must not dismiss it accidentally. Escape dismisses the current dialog without also leaving fallback fullscreen.
- Audit reading help, voice, import, notes/account/join dialogs and the mobile library drawer for the same close/focus/overflow problems; fix confirmed defects without changing account/security boundaries.
- Verify narrow mobile/desktop, themes, keyboard and rendered screenshots, relevant regressions, web build/budget and develop-only deployment. Existing Google $0 policy remains in force.
- Source implementation2a677130 and local/CI acceptance pass: docs/REQ-014-VERIFICATION.md. Hosted deploy/source and interaction verification remain pending Netlify browser authentication.

## [x] REQ-013 — Fullscreen reader, clear transport and verified text
- Enter real browser fullscreen from the reader control; provide an obvious exit and a usable full-window fallback when the browser lacks the API. Keep reading/audio controls accessible and synchronize state after browser exit.
- Rewind/advance by exactly 10 seconds with readable labels, generous mobile touch targets and consistent media-session/native controls.
- Skip cover/publication/dedication/contents and back reference chapters in normal listening, while retaining every chapter for explicit access and preserving saved positions.
- Audit the supplied photo album against the private reading text. Restore photo-verified gaps and, under the owner’s latest instruction, use only the few words needed to complete an obviously broken sentence. Preserve source quote offsets and acoustic cues; never invent timestamps or commit private book text/photos. Record source restorations separately from editorial repairs.
- Polish the existing paper/olive reader and player, verify narrow mobile/desktop, fullscreen/fallback/exit, skip boundaries, themes, accessibility, real book coverage and develop deployment. Google remains paused under the owner's $0 policy; main stays unchanged.
- Plan: docs/plans/REQ-013-reader-controls-text.md. Verified develop source68c7d253, ready deploy6add25a2;45 contracts/types,64 fixture browser checks,2 actual-book cases, web/native exports and5 CI suites pass. Five verified word joins and one minimal reading-only grammar repair preserve original text/cues; no definite omitted clause was identified. Evidence: docs/REQ-013-VERIFICATION.md.

## [ ] REQ-012 — Retired book-specific work
- Preserved on legacy/manifestation; excluded from develop.

## [ ] REQ-011 — Guest reading and reliable account creation
- Guests can read/listen without an account. They cannot save bookmarks, notes, highlights, reading places or offline copies; guest state cannot expose or become another account's data.
- Readers can create their own account. Usernames and email addresses are accepted consistently by web, native, API and database; admin privileges still require a private invitation.
- Sign-in and account-creation fields offer accessible show/hide password controls and clear format/length validation.
- Guest media access is limited to the packaged shared catalog. Personal data and unlisted media remain protected at the server boundary.
- Acceptance: independent security review, positive/negative API/database tests, desktop/mobile rendered flows and inspected screenshots, account isolation, web/native types and exports, current develop deployment and hosted checks.
- Plan: docs/plans/REQ-011-guest-accounts.md.

## [x] REQ-001 — Original read-along
- Historical book-specific acceptance is preserved on legacy/manifestation.

## [x] REQ-002 — A polished accessible reading room
- Responsive library and reader, warm paper/olive design, readable editorial typography, keyboard controls, usable mobile touch targets.
- Light/night themes, text sizing, reduced motion, focused reading mode and purposeful transitions.
- Acceptance: inspected desktop/mobile screenshots, no overflow, critical axe checks, no application console errors.

## [x] REQ-003 — Grow the personal library
- Import PDF and audio, with optional timed-book JSON. Imports without timings use manual pages.
- Device-local progress/bookmarks and offline saving are explicit and recoverable.
- Acceptance: import validation, persistence, empty/error states and offline-range playback checks.

## [ ] REQ-004 — Next.js and Expo delivery
- A shared typed core package provides the book contract and timing logic.
- Website is built/exported and privately deployed. Expo native app uses native audio and reading controls with bundled private book assets.
- Android/iOS bundles are verified. Native signing/store publication requires the owner's build-service credentials and is not represented as verified without a build.
- Starter's branch, continuity, project memory and CI conventions are adapted and checked.


## [ ] REQ-005 — Recheck Expo CLI advisory before native signing/OTA delivery
- 2026-12-04: GHSA-86w9-cpqp-85rv (node-forge) fixed by node-forge 1.4.4; GHSA-mrhx-c7xc-m3w5 (zod via `@expo/cli`) cleared by the Expo SDK 58.1 upgrade (expo 58.1.1, react-native 0.88.1). Full and web/core production audits pass at high severity; three moderate minimatch nodes remain.
- Still open: renewed review and real-device verification of the 58.1 runtime before any signed native or OTA delivery.
- Web/core production dependency audit must remain blocking and pass.
- Keep full tooling audit visible; update the dependency when a verified patch becomes available.
- Signed/native store and Expo OTA workflows require renewed dependency/security review and real-device verification.
- Evidence and reachability assessment: docs/SECURITY-REVIEW.md.

## [ ] REQ-006 — Netlify development delivery
- Deploy exclusively from develop, including its real Netlify branch deploy. Main stays unchanged until the owner explicitly requests promotion after development.
- Use Netlify team don-alex-perera and site pagechime; preserve privacy until app access is enforced.
- Verify a real ready deploy, source revision, assets and access controls; report any necessary account connection action precisely.

## [ ] REQ-007 — Me+ standalone reader accounts and personal notes
- Custom username/password accounts live in isolated Me+ tables; passwords are salted hashes, never plain text. Supabase Auth users are not required.
- Server-side access checks, expiring/revocable sessions and login rate limits protect both data and book files.
- Bookmarks, notes and reading places belong to the authenticated account across web and mobile. Account switching does not expose another reader's device or server data.
- Readers can create/edit/delete notes at a passage/page. Administrators can provision and disable access without sending unsolicited messages.
- Acceptance: independent security review; two-account ownership/negative-path tests; browser login, notes, logout/switch and offline-isolation checks; native types/exports with device limits stated.
- Plan: docs/plans/REQ-007-reader-accounts.md.

REQ-006/007 implementation is in PR #3. Custom Me+ schema/API are live and tested; web/native source, private notes, scoped offline data, revocation and fixture flows pass. Actual Netlify deployment/media routing and positive hosted account verification remain pending CLI/network setup. See docs/READER-ACCOUNTS.md for evidence and precise remaining steps. Do not mark these items complete from source checks alone.


## [x] REQ-008 — Pagechime identity and one development environment
- Use Pagechime in website/mobile wordmarks, titles, install metadata, workspace packages and maintained project documentation.
- Rename the existing Netlify project in place to pagechime; retain dev as the single integration branch and keep production paused.
- Rename the existing GitHub repository to dn-lx/audio-book-library without creating another repository; verify its canonical name before changing source-control bindings.
- Preserve existing accounts, notes/bookmarks, pending logout and account-scoped offline data. Keep deployed API/database and native application identities stable.
- Acceptance: web/native checks and exports, desktop/mobile visual verification, independent review and readback of external identities/privacy settings.
- Plan: docs/plans/REQ-008-audio-book-library.md. Netlify and GitHub canonical names/unchanged IDs and privacy/PR continuity are verified. Types,14 unit tests,93 starter checks,22 browser checks, both full-content native exports and web budget pass; desktop/mobile branding was inspected, including320–1440px wordmark geometry. Independent review found no blocker. No duplicate development site was created.


## [x] REQ-009 — Interactive book reading
- Default to a reflowable Kindle-style text reader for timed books; original PDF is optional.
- Turn reading pages with touch/buttons/keyboard, retain place independently of PDF pagination, and preserve text through font/viewport changes.
- Offer readable serif/sans typography, text size, line spacing, page width, paper/sepia/night surfaces, focus mode and reduced-motion transitions.
- Follow narrated passages; manual page turns pause following without losing audio position. Resume following explicitly.
- Readers can select a quotation, highlight it or attach a note. Notes/highlights and reading place stay account-specific and sync through the existing API.
- Acceptance: meaningful pagination/anchor tests, desktop/mobile browser reading/selection/appearance/persistence tests, accessibility and inspected runtime screenshots, web/native exports and performance checks. Native device/signing limitations remain explicit.
- Plan: docs/plans/REQ-009-ebook-reading.md. Continue single Netlify project ID73688a4b-90ab-4eac-be6d-ef305f33ebc3, now named pagechime by the owner; dev remains integration and prod stays paused.


## [x] REQ-010 — Develop-only workflow and branch deploy
- Create develop from the latest verified reader source and keep implementation on it.
- CI and release-source safeguards use develop/main; promotion to main needs a later explicit owner instruction.
- Verify a ready develop branch deploy on the existing Netlify project, its source revision and preserved private visitor gate. Live application-account/media behavior remains REQ-007.
- Preserve historical branches and close superseded release PR #2 without merging.
- Plan: docs/plans/REQ-010-develop-delivery.md. Evidence: develop created; CI and policy migrated; superseded PR #2 closed without merge; ready Netlify branch-deploy 6adbe48e6d265f521861abbc on 724444ec6cc5c34e38cc58af19e66cbf159e4c0a; main unchanged at 2396458e46609beb8c448221a647491fb90363c9. All five source suites passed on f99a2b224955f924886dff352922792f6af0ba3c; later exact-head checks remain separately recorded.
