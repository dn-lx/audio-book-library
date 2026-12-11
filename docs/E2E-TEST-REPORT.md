# End-to-End Test & Issues Report (2026-12-02)

## Passed
- **TypeScript Check (`npm run typecheck`)**: Passed (`0` errors across `@audio-book-library/core`, `@audio-book-library/web`, `@audio-book-library/mobile`, and server).
- **Production Build (`npm run build`)**: Passed (`apps/web/out` static export).
- **Bundle Budget (`npm run check:budget`)**: Passed (`579 KiB / 900 KiB`).
- **TypeScript Unit & API Tests**: `33/33` passed (`narration-jobs.test.ts`, `supabase-auth.test.ts`, `reader-api.test.ts`, `ingest.test.ts`, `zip.test.ts`, `reading.test.ts`).
- **Python Pipeline Tests**: `6/6` passed (`test_colab_worker.py`, `test_colab_narrator.py`, `test_ingest_book.py`).
- **Live Supabase Worker Endpoint (`POST /worker/claim`)**: Passed (`401` on invalid bearer token; `200 {"job":null}` with `NARRATION_WORKER_SECRET`).

## Failed / Open Issues Recorded
1. **Playwright Desktop E2E (`accounts.spec.ts` + `reader.spec.ts`)**: `8 passed, 7 failed`.
   - `accounts.spec.ts:166` (`offline outbox...`) and `accounts.spec.ts:283` (`guest reading...`): UI controls moved into the new `56px` topbar / `Aa` settings popover during the full-canvas redesign.
   - `reader.spec.ts:23, 61, 109, 144, 177`: Older E2E selectors (`Original PDF`, `Save offline`, `Add a book` wizard steps, chapter drawer) need updating to match the new 4-step wizard and concentrated `Aa` settings popover.
2. **Modal Serverless GPU (`workers/modal_narrator.py`)**: Not yet deployed because `modal` CLI is not installed/authenticated on this Windows host (`~/.modal.toml` missing).
3. **Live GPU Synthesis & Forced Alignment**: Not executed locally (no CUDA GPU or `chatterbox-tts` / `qwen-tts` / `stable-ts` installed on Windows); verified via unit tests with mocked synthesis/alignment and ready to run in Google Colab Pro (`colab/audio_book_narrator.ipynb` Section 7).
