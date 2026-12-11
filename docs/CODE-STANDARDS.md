# Code standards

The same rules apply to all five projects (website, mail, audiobooks, flashcards, dance videos).
Follow them for every new file. Bring old files in line when you restructure them.

## 1. Folder structure

```mermaid
flowchart TD
  root["project"] --> src["src/"]
  root --> tests["tests/ (unit)  and  e2e/ (browser)"]
  root --> db["neon/ (database SQL)"]
  root --> docs["docs/"]
  root --> scripts["scripts/ (developer tools)"]
  src --> app["app/ — pages and routes only, little logic"]
  src --> features["features/ — one folder per thing the user can do"]
  src --> components["components/ — UI used by 2 or more features"]
  src --> lib["lib/ — shared logic without UI"]
  features --> one["features/composer/<br/>components · hooks · logic · styles · types"]
```

Dependencies point one way only:

```mermaid
flowchart LR
  app --> features --> components --> lib
  features --> lib
```

A feature never imports another feature's internal files. Shared code moves to `components/` or `lib/`.

## 2. Names

| What | Style | Example |
|---|---|---|
| File and folder | `kebab-case` | `thread-reader.tsx`, `send-mail.ts` |
| React component | `PascalCase`, same words as the file | `ThreadReader` |
| Hook | `use` + what it gives; file `use-….ts` | `useDraft` in `use-draft.ts` |
| Function | `camelCase`, starts with a verb | `loadThreads`, `formatPrice` |
| Variable | `camelCase`, says what it holds | `unreadCount` |
| True/false value | starts with `is`, `has`, `can` or `should` | `isLoading`, `canSend` |
| Fixed constant | `UPPER_SNAKE_CASE` | `MAX_UPLOAD_BYTES` |
| Type or interface | `PascalCase`, no `I` prefix | `MailThread` |
| Test file | name of the tested file + `.test.ts` | `send-mail.test.ts` |
| CSS module | name of the component | `thread-reader.module.css` |
| Database table | `snake_case`, plural | `mail_threads` |
| Database column | `snake_case` | `created_at` |
| Environment variable | `UPPER_SNAKE_CASE` | `DATABASE_URL` |
| GitHub, Neon and Netlify project | `dnlx-<what it does>` | `dnlx-mail` |

Files that a framework names itself (`page.tsx`, `layout.tsx`, `_layout.tsx`, `[id].tsx`, `App.tsx` in Expo) keep their required names.

Words: use full words (`message`, not `msg`). Use the same word for the same thing everywhere.

## 3. Size and shape

- One file does one job. Aim for under 300 lines; split above 400.
- One function does one thing. Aim for under 50 lines.
- Return early instead of nesting `if` inside `if`.
- No copy-paste: the second copy becomes a shared function.
- Delete unused code. Git remembers it.

## 4. Comments

- Each file starts with 1–3 lines: what it does and who uses it.
- Comment *why*, not *what*.

## 5. Before every commit

Run the project's checks: format, lint, type check and tests. All must pass.

All projects share one setup: `.editorconfig` (editor basics) and `.prettierrc.json` (code format).
Format the files you touch with Prettier, and run `npm run lint` where the project has it. A project on TypeScript 7 has no ESLint yet, because ESLint's TypeScript support does not work with it.

## 6. Changing structure safely

- A restructure commit moves or splits code and changes no behaviour.
- Never edit an SQL migration that has already run.
- Do not rename database tables, columns, environment variables, URLs or stored browser keys as part of a cleanup: live data depends on them.
