# How PageChime works

This guide explains the code in plain English. It is for someone who wants to direct AI coding agents and understand what they change.

It describes the code on the `develop` branch. If the guide and the code disagree, the code is right.

**Contents**

1. [What the app does](#1-what-the-app-does)
2. [The whole system](#2-the-whole-system)
3. [Folder map](#3-folder-map)
4. [How the screens fit together](#4-how-the-screens-fit-together)
5. [Where your data lives](#5-where-your-data-lives)
6. [The database](#6-the-database)
7. [What happens when you do something](#7-what-happens-when-you-do-something)
8. [What moved to Neon and what did not](#8-what-moved-to-neon-and-what-did-not)
9. [I want to change X, open file Y](#9-i-want-to-change-x-open-file-y)
10. [How to run and test it](#10-how-to-run-and-test-it)
11. [Working with a coding agent](#11-working-with-a-coding-agent)
12. [Glossary](#12-glossary)

---

## 1. What the app does

PageChime is a reading room. You can:

- read a book on screen, page by page;
- listen to it, while the spoken word is highlighted;
- save bookmarks, notes and your reading place;
- import your own text or PDF;
- ask for audio to be made from a book (this is switched off for now, see [section 8](#8-what-moved-to-neon-and-what-did-not)).

There are two apps: a **web app** (runs in a browser) and a **mobile app** (runs on a phone). They share some code.

You can use it as a **guest** (nothing is saved) or **signed in** (your place and notes are saved).

---

## 2. The whole system

A **client** is the program you see. A **server** is a program on the internet that the client asks for things. An **API** is the list of questions a server can answer.

```mermaid
flowchart TB
  subgraph clients["What people use"]
    web["Web app<br/>apps/web"]
    mobile["Mobile app<br/>apps/mobile"]
  end
  core["Shared code<br/>packages/core"]
  web -. "uses" .-> core
  mobile -. "uses" .-> core

  subgraph netlify["Netlify - hosts the website"]
    files["Website files<br/>apps/web/out"]
    edge["Edge function<br/>guards book files"]
    readerFn["Function: reader API<br/>accounts, sync, jobs"]
    authFn["Function: sign-in relay"]
    libFn["Function: library relay"]
  end

  subgraph neon["Neon"]
    db[("Postgres database")]
    neonAuth["Neon Auth<br/>email and Google sign-in"]
  end

  subgraph supabase["Supabase - the older service"]
    sbReader["Reader API<br/>same code, older database"]
    sbShared["Shared library<br/>catalog and files"]
  end

  worker["Narration worker<br/>workers/ and scripts/<br/>makes audio with AI voices"]

  web --> files
  web --> edge
  web --> readerFn
  web --> authFn
  web --> libFn
  edge -- "checks who you are" --> readerFn
  readerFn --> db
  readerFn -- "checks sign-in proof" --> neonAuth
  authFn --> neonAuth
  libFn --> sbShared
  mobile --> sbReader
  worker -. "not connected to Neon yet" .-> readerFn
```

In words:

- **Netlify** is the company that puts the website online. It also runs small pieces of server code, called **functions**.
- **Neon** holds the web app's database and handles email and Google sign-in.
- **Supabase** is the service the app used before. The mobile app and the shared bookshelf still use it.
- The **narration worker** is a separate Python program that turns text into speech.

---

## 3. Folder map

```mermaid
flowchart LR
  root["pagechime"]
  root --> apps["apps"]
  apps --> aweb["web<br/>the website"]
  apps --> amob["mobile<br/>the phone app"]
  root --> pk["packages/core<br/>rules both apps share"]
  root --> srv["server<br/>the real server logic"]
  root --> nf["netlify<br/>thin doors to the server logic"]
  root --> neon["neon<br/>database functions for Neon"]
  root --> sb["supabase<br/>older backend, partly still used"]
  root --> wk["workers<br/>cloud audio maker"]
  root --> sc["scripts<br/>build and helper tools"]
  root --> ts["tests<br/>automatic checks"]
  root --> dc["docs<br/>written notes"]
```

| Folder | What is inside |
| --- | --- |
| `apps/web/app` | The web pages and the style sheets (CSS, which sets colors and layout). |
| `apps/web/features` | One folder per thing you can do: `library` (bookshelf), `reader` (the open book), `player`, `search`, `narration` (audio jobs). |
| `apps/web/components` | Pieces shared by those screens: dialogs, buttons, pickers. |
| `apps/web/lib` | Helper logic for the web app: audio playback, saving, sign-in. |
| `apps/mobile` | The phone app. `App.tsx` is its main screen; its parts are in `apps/mobile/features`: `shelf`, `reader`, `player`, `sheets`, `library`, `import`. |
| `packages/core/src` | Code with no screen: book format, page splitting, word highlighting, sync. |
| `server` | Accounts, sessions, sync and audio jobs. |
| `netlify/functions` | Small files that connect web addresses to the code in `server`. |
| `netlify/edge-functions` | A guard that runs before book files are sent. |
| `neon` | SQL (database language) functions, plus notes about the move. |
| `supabase` | **Leftover, but not dead.** The old server entry points and the only copy of the table definitions. |
| `workers`, `colab` | Programs that make audio. |
| `scripts` | Build steps. Many `.mjs` files here are tools for coding agents, not part of the app. |
| `tests` | `*.test.ts` check logic. `tests/e2e` clicks through the app in a real browser. |
| `docs`, `.agents`, `.claude`, `.gemini` | Notes and instructions for people and agents. |

---

## 4. How the screens fit together

A **component** is one reusable piece of the screen. A component can contain other components.

```mermaid
flowchart TD
  page["app/page.tsx<br/>the home page"] --> gate["AccountGate<br/>sign in, or continue as guest"]
  gate --> reader["ReaderApp<br/>sidebar, bookshelf and dialogs"]

  reader --> shelf["Bookshelf<br/>part of ReaderApp"]
  reader --> book["BookReader<br/>the open book"]
  reader --> player["Player<br/>play bar at the bottom"]
  book --> pdf["PdfPage<br/>shows the original PDF"]

  reader --> add["AddBookWizard<br/>import a book"]
  add --> drop["FileDropzone"]
  add --> voice["VoicePicker<br/>choose a voice"]
  reader --> audio["CreateAudioDialog<br/>in VoicePicker.tsx"]
  reader --> acct["AccountPanel<br/>account and admin tools"]
  acct --> sync["SyncChoice<br/>which copy to keep"]
  reader --> themes["ThemePicker<br/>three looks"]
  reader --> publish["SharedBookUpload<br/>admin publishes a book"]
```

Most dialogs are drawn inside one shared component, `modal.tsx`.

Some logic has no picture of its own. These are called **hooks**:

```mermaid
flowchart LR
  gate["AccountGate"] -- "provides" --> ctx["useAccount<br/>who you are and your saved data"]
  ctx --> reader["ReaderApp and BookReader"]
  reader --> play["usePlayback<br/>the one audio player"]
  reader --> full["useReaderFullscreen"]
  play --> store["storage.ts<br/>saves your place"]
  store --> syncer["ReaderSync<br/>sends changes to the server"]
```

The **mobile app** is arranged in a similar way:

```mermaid
flowchart TD
  entry["index.ts"] --> app["App.tsx"]
  app --> look["LookProvider<br/>theme.tsx"]
  look --> gate["ReaderAccountGate<br/>reader-account.tsx + features/account/"]
  gate --> main["AudioBookLibraryApp<br/>shelf, reader, player"]
  main --> head["app-header.tsx<br/>top bar"]
  main --> shelf["shelf-screen.tsx<br/>bookshelf"]
  main --> open["reader-screen.tsx<br/>the open book"]
  main --> bar["player-bar.tsx<br/>audio player"]
  main --> sheets["app-sheet.tsx<br/>panels from the bottom"]
  open --> text["book-text.tsx<br/>the reading page"]
  open --> pdf["native-pdf.tsx<br/>the original PDF"]
  sheets --> picker["theme-picker.tsx"]
  text --> html["book-text-html.ts<br/>builds the page"]
```

---

## 5. Where your data lives

```mermaid
flowchart LR
  subgraph device["Your device"]
    idb["IndexedDB<br/>books you imported"]
    ls["localStorage<br/>place, bookmarks, notes, settings"]
    cache["Cache Storage<br/>books saved for offline"]
    cookie["Cookie<br/>keeps you signed in"]
  end
  subgraph cloud["The server database"]
    state["Place, bookmarks, notes"]
    account["Account and session"]
    jobs["Audio requests and credit"]
  end
  ls <-->|"synced"| state
  cookie --> account
```

Important points:

- **Imported books stay on your device.** They are not uploaded, unless you ask for audio. Then the text is sent.
- **Each account has its own drawer** on the device, so two people on one computer do not mix.
- **Guests save nothing.** Everything is forgotten when the page closes.
- Names that start with `leaf` are the app's old name. **Do not rename them.** People would lose their saved data.

---

## 6. The database

A **database** stores information in **tables**. A table is like a spreadsheet. A line in it is a **row**. A **key** is the value that identifies a row, or points to a row in another table.

This diagram is built from the SQL files in `supabase/migrations`. The Neon database holds a copy of the same tables. `neon/functions.sql` holds the database functions. `PK` means "identifies the row". `FK` means "points to another table".

```mermaid
erDiagram
  book_reader_accounts ||--o{ book_reader_sessions : "is signed in with"
  book_reader_accounts ||--o{ book_reader_state : "saves"
  book_reader_accounts |o--o{ book_reader_invites : "creates"
  book_reader_accounts ||--o{ book_narration_jobs : "requests"
  book_reader_accounts ||--o{ book_credit_ledger : "has credit lines"
  book_reader_accounts ||--o{ book_reader_shared_books : "publishes"
  narration_engines ||--o{ book_narration_jobs : "speaks"
  book_narration_jobs |o..o{ book_credit_ledger : "charge or refund"

  book_reader_accounts {
    uuid id PK
    text username
    text display_name
    text password_hash
    text role
    boolean active
    int session_version
    uuid supabase_user_id
    text email
  }
  book_reader_sessions {
    text token_hash PK
    uuid account_id FK
    timestamptz expires_at
    int session_version
  }
  book_reader_invites {
    text token_hash PK
    text role
    timestamptz expires_at
    timestamptz used_at
    uuid created_by FK
  }
  book_reader_state {
    uuid account_id PK
    text key PK
    jsonb value
    int revision
    timestamptz updated_at
  }
  book_narration_jobs {
    uuid id PK
    uuid account_id FK
    text book_id
    text title
    text engine FK
    text voice_preset
    jsonb source_json
    text status
    int progress_pct
    numeric quoted_usd
    numeric charged_usd
    text result_zip_path
  }
  narration_engines {
    text id PK
    text label
    jsonb voices
    numeric usd_per_10k_chars
    boolean enabled
  }
  book_credit_ledger {
    bigint id PK
    uuid account_id FK
    numeric amount_usd
    uuid job_id
    text reason
  }
  book_reader_shared_books {
    text id PK
    uuid owner_id FK
    jsonb package
    jsonb files
    text status
  }
  book_reader_rate_limits {
    text key PK
    int hits
    timestamptz window_start
  }
  book_reader_library_keys {
    text token_hash PK
    text scope
    text label
    timestamptz expires_at
  }
```

| Table | In plain words |
| --- | --- |
| `book_reader_accounts` | One row per person. `supabase_user_id` now holds the **Neon** sign-in id (old name). |
| `book_reader_sessions` | Who is signed in right now. Ends after 7 days. |
| `book_reader_invites` | One-time invitation links. |
| `book_reader_state` | Your reading places, bookmarks and notes. |
| `book_narration_jobs` | Requests to make audio, and how far they are. |
| `narration_engines` | The voices on offer and their prices. |
| `book_credit_ledger` | Money in and out for audio. Your balance is the sum. |
| `book_reader_shared_books` | Books on the shared shelf. |
| `book_reader_rate_limits` | Counts attempts, to stop password guessing. |
| `book_reader_library_keys` | Keys that let the build download private book files. |

---

## 7. What happens when you do something

In these diagrams, time goes from top to bottom.

### 7.1 Sign in with email or Google

A **token** is a long random text that proves who you are. A **cookie** is a small note the browser sends back with every request.

```mermaid
sequenceDiagram
  actor You
  participant Web as Web app
  participant Relay as Sign-in relay
  participant Auth as Neon Auth
  participant API as Reader API
  participant DB as Neon database

  You->>Web: Type email and password, or press Google
  Web->>Relay: Sign in
  Relay->>Auth: Pass it on
  Auth-->>Web: Proof of sign-in, a short-lived token
  Web->>API: Here is my proof
  API->>Auth: Fetch the public keys to check it
  API->>DB: Find or create the account
  API->>DB: Create a 7 day session
  API-->>Web: Session cookie
  Web-->>You: Your bookshelf
```

The cookie is **HttpOnly**. This means code on the page cannot read it, so it is harder to steal.

Old accounts can also sign in with a username and password. That skips Neon Auth.

Files: `account-gate.tsx`, `features/account/`, `lib/supabase-auth.ts` (the name is old, it talks to Neon), `netlify/functions/neon-auth.ts`, `server/web-boundary.ts`, `server/reader-api.ts`.

### 7.2 Import a book

```mermaid
sequenceDiagram
  actor You
  participant Wizard as AddBookWizard
  participant Core as Shared code
  participant Device as Device storage
  participant API as Reader API

  You->>Wizard: Give a GitHub link, text or a PDF
  Wizard->>Wizard: Read the text inside the browser
  Wizard->>Core: Split into chapters and paragraphs
  You->>Wizard: Choose title, cover and voice
  Wizard->>Device: Save the book
  opt You asked for audio
    Wizard->>API: Request an audio job
  end
  Wizard-->>You: The book is on your shelf
```

### 7.3 Listen, and save your place

**Sync** means making the server and your device agree.

```mermaid
sequenceDiagram
  actor You
  participant Screen as BookReader
  participant Player as usePlayback
  participant Device as Device storage
  participant Sync as ReaderSync
  participant API as Reader API
  participant DB as Database

  You->>Screen: Press play
  Screen->>Player: Play
  loop While playing
    Player-->>Screen: Current time
    Screen->>Screen: Highlight the spoken word
    Player->>Device: Save the place about every second
  end
  Device->>Sync: Something changed
  Sync->>API: Send the change with its revision number
  API->>DB: Save only if the revision still matches
  alt It matches
    API-->>Sync: Saved
  else Another device changed it first
    API-->>Sync: Conflict
    Note over Sync: Reading place - the newer one wins. Note or bookmark - you choose.
  end
```

If you are offline, changes wait in a queue on your device and are sent later.

### 7.4 Make audio from a book

This is how it is **designed**. On the Neon version the worker is **not connected**. A request waits, then fails after 30 minutes and the credit is returned.

```mermaid
sequenceDiagram
  actor You
  participant Web as Web app
  participant API as Reader API
  participant DB as Database
  participant Worker as Narration worker
  participant Store as File storage

  You->>Web: Create audio
  Web->>API: Send the text and the chosen voice
  API->>DB: Check price, credit and limits, then queue the job
  API-->>Web: Job accepted
  API-->>Worker: Wake up
  Worker->>API: Give me a job
  Worker->>Worker: Speak the text and time each word
  Worker->>Store: Upload a ZIP of audio files
  Worker->>API: Job is ready
  loop Every few seconds
    Web->>API: Is my job ready
  end
  Web->>API: Download the ZIP
  Web->>Web: Unpack it and attach the audio to the book
```

One book can be at most 5,000 words.

### 7.5 Open a book file

```mermaid
sequenceDiagram
  participant Web as Web app
  participant Guard as Edge function
  participant API as Reader API
  participant Lib as Supabase shared library
  participant Files as Website files

  Web->>Guard: Please send this book file
  alt It is a shared library book
    Guard-->>Web: Go to the library address instead
    Web->>Lib: Ask through the library relay
    Lib-->>Web: A temporary download link
  else It is free for guests
    Guard->>Files: Fetch
    Files-->>Web: The file
  else It is private
    Guard->>API: Is this person signed in
    API-->>Guard: Yes or no
    Guard-->>Web: The file, or a refusal
  end
```

---

## 8. What moved to Neon and what did not

The app is **partly** moved. This matters when you ask an agent to change the server.

| Part | Where it runs now |
| --- | --- |
| Web: accounts, sign-in, sync, admin | **Neon** and Netlify |
| Web: shared bookshelf (viewing) | Supabase |
| Web: publishing to the shared bookshelf | Does not work at the moment |
| Web: making audio | Does not work at the moment (no worker connected) |
| Web: downloading finished audio | Needs Supabase file storage, which is not connected |
| Mobile app: everything online | Supabase |

So:

- Do **not** delete `supabase/`. The mobile app and the shared shelf depend on it, and the table definitions are only there.
- A change to `server/reader-api.ts` reaches the web app after a Netlify deploy. It does **not** reach the mobile app until the Supabase function is deployed again.
- The `/about/` page still describes the Supabase setup.

More detail: [`neon/README.md`](../neon/README.md).

The server needs these **environment variables** (settings kept outside the code): `DATABASE_URL`, `NEON_AUTH_URL`, and `PAGECHIME_LIBRARY_KEY` or `PAGECHIME_PRODUCTION_LIBRARY_KEY`. **Never write their values into any file.**

---

## 9. I want to change X, open file Y

| I want to change... | Open |
| --- | --- |
| The main screen as a whole | `apps/web/features/library/reader-app.tsx` (drawing) and `use-reader-app.ts` (logic) |
| The bookshelf | `apps/web/features/library/shelf-view.tsx` and `shelf-book-card.tsx` |
| The sidebar or top bar | `apps/web/features/library/library-sidebar.tsx` and `library-topbar.tsx` |
| The notes, help or install dialog | `apps/web/features/library/notes-dialog.tsx`, `help-dialog.tsx`, `install-dialog.tsx` |
| The reading page | `apps/web/features/reader/book-reader.tsx` and `reading-text.tsx` |
| Text size, spacing and paper colour | `apps/web/features/reader/appearance-dialog.tsx` |
| Page turning, keyboard keys, selected text | `apps/web/features/reader/use-reading-actions.ts` and `page-nav.tsx` |
| The buttons above the page | `apps/web/features/reader/reader-tools.tsx` |
| Following the spoken word | `apps/web/features/reader/use-narration-tracking.ts` |
| The play bar at the bottom | `apps/web/features/player/player.tsx` |
| Play, pause, skip, speed, sleep timer | `apps/web/lib/playback.ts`, `apps/web/features/player/` (sleep timer, lock-screen buttons) |
| The sign-in screen | `apps/web/components/account-gate.tsx`, `apps/web/features/account/` (page and session logic) |
| Email or Google sign-in | `apps/web/lib/supabase-auth.ts` |
| The account panel or admin tools | `apps/web/components/account-panel.tsx` |
| Importing a book | `apps/web/components/add-book-wizard.tsx`, `apps/web/features/import/` (the steps) |
| Voice choice and price display | `apps/web/components/voice-picker.tsx` |
| Publishing a shared book | `apps/web/components/shared-book-upload.tsx` |
| Colors and layout | `apps/web/app/globals.css` (base colors and shell), `apps/web/app/styles/`, `apps/web/app/themes.css` |
| The list of themes | `apps/web/lib/look.ts` and `apps/mobile/look.ts` (keep both the same) |
| The about page | `apps/web/app/about/page.tsx` |
| How text is split into pages | `packages/core/src/reading.ts` |
| Word highlighting | `packages/core/src/word-following.ts` |
| What makes a book file valid | `packages/core/src/index.ts` |
| Syncing between devices | `packages/core/src/reader-account.ts` |
| Multiple audio versions of a book | `packages/core/src/editions.ts` |
| Username and password rules | `packages/core/src/account-details.ts` and `server/reader-api.ts` |
| Password hashing, request checks, database access | `server/reader/` (helpers of `reader-api.ts`) |
| A server address (API route) | the matching `*-routes.ts` file in `server/reader/`, and allow it in `server/web-boundary.ts` |
| The word limit for audio | `AUDIO_WORD_LIMIT` in `packages/core/src/reader-account.ts` |
| Limits on audio jobs, credit rules | `neon/functions.sql` (ask first, it is the live database) |
| What works offline | `scripts/service-worker.js` |
| The phone app's bookshelf | `apps/mobile/features/shelf/` |
| The phone app's reading screen | `apps/mobile/features/reader/` |
| The phone app's audio player | `apps/mobile/features/player/` |
| The phone app's pop-up panels (notes, bookmarks, account) | `apps/mobile/features/sheets/` |
| The phone app's colours and spacing | `apps/mobile/styles.ts` |
| Adding your own book on the phone | `apps/mobile/features/import/import-book.tsx` |
| The phone app's sign-in | `apps/mobile/reader-account.tsx`, `apps/mobile/features/account/` |
| How audio is generated | `workers/modal_narrator.py` and `scripts/colab_worker.py` |
| Website hosting settings | `netlify.toml` |

---

## 10. How to run and test it

You need **Node** version 24 (it runs JavaScript on your computer). Open a terminal in the project folder.

**Install, once:**

```sh
npm ci
```

**Run the whole web app on your computer, with a pretend database:**

```sh
npm run build
node --import tsx scripts/serve-test.mts
```

Then open `http://localhost:4174`. Nothing here touches real data. Test accounts are defined in `tests/fixtures/reader-database.ts`.

**Quick preview while changing the look:**

```sh
npm run dev
```

This reloads as you edit, but it has no server, so sign-in does not work.

**Phone app:**

```sh
npm run dev:mobile
```

**Checks:**

| Command | What it checks |
| --- | --- |
| `npm run typecheck` | The code fits together (types match). |
| `npm test` | The logic tests. |
| `npm run check` | Both of the above, plus the documentation. |
| `npm run build` | The website can be built. |
| `npm run check:budget` | The website is not too big to download. |
| `npm run test:e2e` | A robot clicks through the app. First time, run `npx playwright install chromium`. |

On Windows, a few tests can fail only because of missing system permissions or a Linux-only Python feature.

**Publishing:** work goes to the `develop` branch, which has its own test website. `main` is the real website and changes only when the owner says so. See [`AGENTS.md`](../AGENTS.md).

---

## 11. Working with a coding agent

A **coding agent** is an AI that reads and changes the code for you.

Good requests say **what you want to see**, **where**, **what must not change**, and **how to check it**.

Five examples you can copy:

1. > In the web app, add a "Skip 30 seconds" option next to the current skip buttons in the bottom player. Keep the existing buttons. Run `npm run typecheck` and show me a screenshot from the local test server.

2. > When a bookmark is saved, the message should say "Bookmark saved on page N". Change only the web app. Tell me which files you changed and why.

3. > Explain, without changing anything, what happens from the moment I press "Create audio" until the audio plays. Point to the files and say which part does not work on Neon yet.

4. > Add a fourth theme called "Sepia Evening" to both web and mobile. Follow how the other three themes are defined. Run `npm test` so the theme parity test passes.

5. > Move the sidebar styles from `globals.css` into their own file. Do not change how anything behaves or looks. Run typecheck, the tests and the browser tests.

Habits that help:

- Ask for **one change at a time**.
- Ask the agent to **explain its plan first** for anything that touches the database or sign-in.
- Ask it to **run the checks** and show you the result.
- Never paste passwords or keys into a chat or a file.

---

## 12. Glossary

| Word | Meaning |
| --- | --- |
| **API** | The list of requests a server understands. |
| **Branch** | A separate line of work in Git. Here: `develop` and `main`. |
| **Build** | Turning source code into the files that are actually published. |
| **Cache** | A saved copy, so something loads faster or works offline. |
| **Component** | One reusable piece of the screen. |
| **Cookie** | A small note the browser sends back to the website. |
| **Database** | Where the server keeps information. |
| **Deploy** | Putting a new version online. |
| **Edge function** | Server code that runs just before a file is sent to you. |
| **Environment variable** | A setting kept outside the code, often secret. |
| **Expo / React Native** | Tools for building phone apps with JavaScript. |
| **Function (Netlify)** | A small piece of server code that runs when asked. |
| **Git** | The tool that records every change to the code. |
| **Hook** | Reusable logic for components. Its name starts with `use`. |
| **IndexedDB / localStorage** | Two places in the browser to store data. |
| **Next.js / React** | Tools for building websites. |
| **PWA / service worker** | Makes a website installable and usable offline. |
| **Server** | A computer program on the internet that answers requests. |
| **Session** | The period during which you stay signed in. |
| **SQL** | The language used to talk to a database. |
| **Sync** | Making two copies of data agree. |
| **Token** | A long random text that proves who you are. |
| **TTS** | "Text to speech": making a computer read aloud. |
| **TypeScript** | JavaScript with type checks. Files end in `.ts` or `.tsx`. |
