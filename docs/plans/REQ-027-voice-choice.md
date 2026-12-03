# REQ-027: Voice choice, price estimates and several audio versions per book

Status: proposal, 2026-12-03. Nothing here is built. A full PageChime redesign is planned for later (owner direction, same date).

## Goal

A reader uploads a book once, then creates one or more audio versions of it, choosing engine and voice each time and seeing the estimated price first.

## What blocks this today

- The app holds one set of audio per book (`StoredBook.audio`); a finished job attaches only if the book has none.
- `book_narration_jobs` already allows many jobs per `book_id`, but `engine` is limited by a check constraint to `chatterbox`, `qwen`, `kokoro`.
- One Modal function narrates a whole book and stops at 1,800 seconds. At the measured speed below that is roughly 7,000 to 8,000 characters. The 5,000-word limit (REQ-025) allows about 28,000.

## Measured cost of the current voice

17 ready jobs on 2026-12-02: 72,587 characters in 17,022 job-seconds (about 0.23 s per character). At Modal's T4 rate of $0.000150/s this is about **$0.35 per 10,000 characters** for GPU alone. Job time is `updated_at - created_at`, so it includes queueing and start-up; CPU and memory charges are not included. Treat it as a rough figure until the worker records GPU seconds.

## Engines

Price is per 10,000 characters (about 1,800 English words). A 300,000-character book is 30 units.

| Engine | Runs on | Licence / terms | Price per 10k | 300k book | Confidence | Phase |
|---|---|---|---|---|---|---|
| Qwen3-TTS 1.7B (current) | Modal T4 | Apache-2.0 | ~$0.35 | ~$10.50 | measured, rough | 1 |
| Alibaba qwen-audio-3.1-tts-plus | Alibaba API (Singapore) | paid API | $0.30 | $9 | published price; API never run | 1 |
| Kokoro 82M | Modal CPU | Apache-2.0 | expected lowest | unmeasured | licence from secondary source | 2 |
| Chatterbox | Modal GPU | MIT, audio is watermarked | unmeasured | unmeasured | ran locally 2026-10-25 | 2 |
| VoxCPM2 | Modal GPU (~8 GB) | Apache-2.0 (reported) | unmeasured | unmeasured | secondary source | evaluate |
| Inworld TTS-2 / Flash | API | paid | ~$0.25 / ~$0.15 | ~$7.50 / ~$4.50 | vendor blog | 3 |
| Google Chirp 3 HD | API | paid, monthly free tier reported | ~$0.30 | ~$9 | secondary source; blocked by the $0 Google policy in CONTENT-AND-VOICES.md | 3, needs owner |
| ElevenLabs | API | paid | ~$0.80 to $1.66 | ~$24 to $50 | sources disagree | 3 |

Not proposed: XTTS-v2 and Voxtral (non-commercial licences), Fish Audio open weights (commercial terms unclear), Piper (GPL engine).

Before enabling any engine: check the licence on its official page, verify the price, and run the same test passage for listening and timing.

## Architecture

```
Browser: book -> "Create audio" -> engine + voice -> price estimate -> confirm
   |
book-reader-api:  GET /narration/engines   POST /narration/quote   POST /narration/jobs
   |               (catalog, price and limits are decided here, never by the browser)
Postgres:         narration_engines, book_narration_jobs
   |
Modal trigger -> coordinator (CPU) -> one task per chapter part -> adapter for the engine
   |                                    qwen3 (GPU) | chatterbox (GPU) | kokoro (CPU) | hosted API (CPU)
coordinator: align words, package, upload, record actual cost
   |
Browser: adds the result as a new audio version of the same book
```

### Engine catalog

Table `narration_engines`: `id`, `label`, `runner` (`modal_gpu`, `modal_cpu`, `hosted_api`), `model`, `voices` (JSON: id, label, language, sample URL), `usd_per_10k_chars`, `enabled`, `text_destination`, `licence`, `max_chars`. Adding or switching off a voice is a data change.

### Jobs

Replace the engine check constraint with a reference to the catalog. Add `voice_id`, `char_count`, `quoted_usd`, `actual_usd`, `compute_seconds`, `engine_used`.

### Worker

- One adapter contract: text part and voice in, 16-bit PCM WAV out. This also covers the removed Chatterbox failure (float WAV, "unknown format: 3").
- One Modal image per engine; Qwen and Chatterbox need different Transformers versions.
- The coordinator splits long chapters into parts, runs them in parallel, retries a failed part only and keeps finished parts. This removes the 30-minute ceiling.
- Chunk cache key includes engine, model and voice.

### Several versions per book

`StoredBook` gains `editions[]` (job id, engine, voice, chapter audio and word timing, duration, price) and `activeEditionId`. Existing audio becomes the first edition. Reading position is kept as a text anchor, so changing voice keeps the place. Editions can be deleted. At the current 96 kbps a 300,000-character book is very roughly 200 to 250 MB per edition; use 64 kbps and move results to the existing R2 bucket before offering long books.

### Price

Estimate = characters x catalog rate, shown before confirmation and stored on the job. Actual cost is recorded afterwards to correct the rates. Showing a price is not charging it: payments are a separate decision. Until then keep per-account daily limits, add a monthly spending cap across all accounts, and set a budget limit in Modal and Alibaba.

### Fallback

Once the reader chooses an engine and a price, a silent switch is misleading. Proposed: on failure, offer "Retry with another voice"; if automatic fallback stays, label the edition with `engine_used`. This changes the REQ-026 behaviour and needs the owner's decision.

### Safety

Keys stay in Modal secrets. Each engine states where book text goes before confirmation. Voice cloning from uploaded samples is out of scope until consent and abuse rules exist.

## Phases

1. Catalog, quote, price display, several editions, chapter-part coordinator; engines Qwen3-TTS and Alibaba Plus. Includes the pending REQ-025 migration and function deploy.
2. Kokoro and Chatterbox, voice samples to listen to before choosing.
3. Further hosted APIs, only those that win a listening test at an acceptable price.
4. Full redesign. Phase 1 interface stays minimal so it is not built twice.

## Open decisions

- Who pays: owner only (estimates for information), or readers (payments needed)?
- Keep automatic fallback, or ask the reader?
- Lift the Google $0 policy?

## Sources

[Modal pricing](https://modal.com/pricing), [Alibaba model pricing](https://www.alibabacloud.com/help/en/model-studio/model-pricing), [open TTS licences (secondary)](https://quantacloud.net/guides/open-source-tts-models), [TTS API prices (secondary)](https://www.assemblyai.com/blog/tts-api-pricing), [Inworld comparison (vendor)](https://inworld.ai/resources/tts-api-pricing-comparison), [REQ-015 auditions](REQ-015-free-voice-auditions.md).
