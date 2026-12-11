# Pagechime · Read & Listen

**New here? Read [How PageChime works](docs/HOW-IT-WORKS.md): plain English, with diagrams.**

A quiet reading room for web and mobile. Import a PDF and audio to read and listen. The former book-specific setup is preserved on legacy/manifestation.


Built with **Next.js 16**, **Expo 58 / React Native**, TypeScript and the engineering foundation from [Agent Project Starter](https://github.com/dn-lx/agent-project-starter).

## Run locally

Node 24 and npm 11 are recommended.

```sh
npm ci
npm run prepare:assets
# Web authentication uses the Netlify API function; see docs/READER-ACCOUNTS.md.
# For native development:
npm run dev:mobile
```


## What is included

- Responsive library, reading view, original PDF, passage highlighting and page following.
- Chapters, seeking, playback speed, account-owned bookmarks, notes and synced reading progress, paper/night themes and reduced motion.
- Explicit offline downloads on the web, including audio range requests; imported books stay on the device.
- Native Expo audio, local PDF rendering, file imports and bundled book support. Background playback is configured; device testing is required before store release. Native sleep timer requires Pagechime to remain open.

## Project layout

| Path | Purpose |
| --- | --- |
| `apps/web` | Next.js website, static export and PWA |
| `apps/mobile` | Expo native iOS / Android application |
| `packages/core` | Shared book schema, timing, seeking and validation |
| `scripts` | Asset preparation, optional voice generation and verification |
| `tests` | Original fixtures, core and browser tests, starter tooling tests |

UI uses Newsreader / DM Sans on web, native editorial serif typography, warm paper and olive colors, and restrained Motion / native animations. Data and timing are shared; UI is adapted to each platform.

## Build


```sh
npm run build
npm run build:mobile
```

Web output is `apps/web/out`. Native exports are JavaScript/asset bundles, **not signed APKs or IPAs**. Follow [native delivery](docs/NATIVE-DELIVERY.md) for EAS builds and device checks.

## Verification and delivery

```sh
npm run check
npm run build
npm run check:budget
npx playwright install chromium
npm run test:e2e
npm run build:mobile
node scripts/test-starter.mjs
```

CI builds without private content and tests using the original fixture. See [verification evidence](docs/AUDIO-BOOK-LIBRARY-VERIFICATION.md), [project memory](docs/PROJECT-MEMORY.md), and [operations](docs/OPERATIONS-RECOVERY.md). All current implementation stays on `develop`. Changes reach `main` only after the owner explicitly requests promotion when development is complete.
