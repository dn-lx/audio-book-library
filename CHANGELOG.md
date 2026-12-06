# Changelog

## Unreleased

- Review the title, author, cover and voice before importing GitHub Markdown, text or a PDF. Read extracted PDF text or open the original, and add narration when selectable text is available. The shelf uses plain-language voice and progress labels, and returning to it pauses playback. The new About page explains the technology, storage and database.

- Queue up to five narration jobs per reader, with 50 active jobs across the service and five slots reserved for administrators. Duplicate jobs for the same book and voice are declined. Qwen-Audio Plus appears first and automatically finishes on Modal Qwen if Alibaba synthesis is unavailable. Audio editions show voice names, keep their book's cover color, and scanned PDF-only books can open without extracted text. The new limits and fallback require migration `20261207000000_parallel_narration_jobs.sql`, the reader API, and the Modal worker.

- Fix six problems found in a third audit. One visitor can no longer block sign-in for others. A reading place saved on two devices now resolves to the newer one, and a changed note or bookmark asks on the page which version to keep. Each account has a storage limit. The 5,000-word audio limit is shown before you create audio. The browser Back button returns to the bookshelf, a reload returns to the open book, and guests stay guests after a reload. Reading Room book cards have room around their text on phones. Needs migration `20261206000000_reader_state_limits.sql` and a redeploy of `book-reader-api`.

- Fix the problems found in two audits of the development site. Failed narration jobs show a plain message instead of internal errors (the API part needs `book-reader-api` redeployed). Shelf progress, Continue and chapter labels agree for text-only books, and the reader percentage no longer drops when the window is resized. Add-book, note, publishing and sign-in forms say what is missing. The account menu and bookmark message close when you move on, Themes has a Done button, and the mobile header, reader bar, covers, library drawer and sign-in page no longer overflow or wrap badly at widths from 320 pixels.

- New web look, Open Shelf (bright, book covers first), is the default. A Themes button switches to Reading Room (the earlier warm look) or Night Studio (dark, listening queue); the choice is remembered on that device. Voices and engines are now chosen from tiles, and wide screens list chapters beside the page. The mobile app is unchanged.

- Update the iOS and Android app to Expo SDK 58.1 and React Native 0.88.1 to clear a high-severity tooling advisory. Native builds need to be rebuilt; not yet verified on a device.

- Fix the floating audio player covering the page-turn buttons in the fullscreen reader, give the seek bar its own row on narrow screens, use icon buttons in the phone reader toolbar, and keep short reading pages at full width so text no longer repeats after a page turn.

- Choose the narrator engine and voice with an estimated price, keep several audio versions of a book and switch between them without losing your place; administrators can add audio credit. Needs the matching backend deployed.
- Add the optional Alibaba voice and tell users where their book text is sent.
- Accept existing shorter passwords at sign-in, and create an audiobook from pasted text or a GitHub URL with one button.
- Add an optional Alibaba Qwen-Audio 3.1 TTS Plus narration voice to the worker, off until its key is configured.
- Limit audio generation with clear busy, daily-limit and sign-in messages, a "Try again" button and a free-slot count; remove the broken Chatterbox choice, fix stray question marks and show book covers. The new limits take effect only after the backend and worker are deployed.

- Restore reader controls, shelf metadata and one-click narration for local text books.

- Begin a compact web reading layout and four-step audiobook creation flow.

- Show narration progress on the shelf and attach completed audio to local books.

- Add account-scoped narration job APIs and worker storage signing.

- Simplify the web library, account, import and reading interfaces.

- Add Supabase email and Google sign-in alongside legacy reader accounts.

- Added a three-step book import for text, GitHub, Colab bundles and PDF/audio, including text-only reading.

- Added a resumable Colab narration and word-alignment preparation pipeline.

- Added normalized book-source ingestion for Markdown, GitHub, PDF, photos, EPUB, web pages and text, with optional OCR and voice preferences.

- Removed the book-specific bundled catalog and narration choices; the prior setup is preserved on legacy/manifestation.

## [Unreleased]

- Add a Qwen3 narration option with its own word timing when a verified private recording is available.
- Update Next.js to 16.4.6 to address the security advisory reported during the build.
- Let the desktop reading page grow into the available window height, with stable page turns and accessible footer controls.
- Open books in a full-window reader on phones that stays active when the browser suspends and resumes the tab. Compact controls give the page more room.
- Put voice selection in the reading toolbar and keep audio-follow in the Voice menu.

## [0.3.0] - 2026-11-05

- Add a versioned reusable book description and admin publishing of multiple PDF editions, ordered audio tracks and an optional cover to a private shared library.
- Verify each immutable upload's hash, size and file signature before publication, retain resumable drafts, enforce administrator sessions and bound shared storage.
- Show each PDF edition's own page count and retain manual reading position through untimed audio navigation.
- Show the selected voice accurately, including for books that use supplied audio, and start shelf playback at the first listening chapter or the saved position.

## [0.2.1] - 2026-10-27

- Prepare the complete improved Kokoro Emma recording as a separate listening edition in six continuous parts. Preserve the source MP3's encoded audio, the original timed Kokoro edition and Piper; PDF pages remain manual until new acoustic timings are available.
- Retain a manually selected PDF page across audio-only part navigation, automatic advance, seeks and reloads.
- Bound the multi-voice private catalog at 320 MiB total while retaining the 24 MiB per-file cap, 256-file cap and existing digest, origin, path and authorization checks.
- Require a dedicated production build secret and fail closed for a missing production private-library connection. Production publishing remains pending the verified private catalog upload and hosted checks.

## [0.2.0] - 2026-10-27

- Promote the Pagechime web and native source from develop to main under the owner's explicit approval on 2026-10-27.
- Add standalone reader accounts, guest reading/listening, private notes and account-scoped bookmarks and reading progress.
- Add reflowable ebook pages, exact quotation notes and highlights, durable reading anchors, typography controls and paper, sepia and night themes.
- Improve fullscreen reading, centered playback controls, 10-second seeking, early-seek handling and reference-section skipping while retaining complete Contents.
- Synchronize ebook navigation with playback and preserve the visible source-text position when changing between narration layouts.
- Add the complete Piper Cori narration with independent passage timings while retaining Kokoro Emma and its acoustic word cues.
- Restore private book assets through a capability-protected, hash-verified immutable library; keep book text, media and credentials outside public Git.
- Apply verified reading-only word joins and minimal editorial repairs while preserving source editions, quotation offsets and timing anchors.
- Repair account save races and stale sync timers, PDF edition persistence, short-screen dialogs, mobile reading space and night-theme contrast.
- Add private resumable local voice preparation; incomplete Qwen and Chatterbox recordings remain outside the website catalog.
- Enforce the owner's Google synthesis budget of $0 before provider credentials or network requests.
- Keep web/native exports separate from signed device/store acceptance. The tracked Expo native-tooling advisory remains open under REQ-005; the blocking web audit passes.

## [0.1.0] - 2026-10-23
