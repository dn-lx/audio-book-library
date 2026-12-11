# Skill Index

Load this file only when the correct specialist path is not already obvious. Do not preload the skill catalog at session start.

| Trigger | Skill |
| --- | --- |
| Broad/stalled/end-to-end task | `task-routing` |
| Resume interrupted work | `task-continuity` |
| Choose host/model/parallelism | `execution-routing` |
| New project from starter | `project-bootstrap` |
| External MCP/connector work | `mcp-usage` |
| Current third-party API/SDK docs | `context7` |
| Code relationships/change impact | `graphify` |
| Context retrieval, session memory, or durable write-back | `memory-context` |
| Book ingestion, narration, alignment, or PageChime audiobook export | `audiobook-production` |
| Non-trivial delivery plan | `implementation-planning` |
| Test harness/fixtures/regression coverage | `test-engineering` |
| Focused UI bug: contrast/alignment/overflow/clipping/responsive | `frontend-verification` |
| Broad mobile/responsive breakpoint audit | `responsive-ui-audit` + `frontend-verification` |
| Major design/redesign/UX direction | `design-stack` |
| Premium visual redesign execution | `premium-redesign` + `design-stack` |
| Runtime animation beyond CSS | `motion-runtime` |
| Accessibility/screenshot regression | `accessibility-visual-regression` |
| Performance regression/budget | `performance-budget` |
| Analytics/events/flags | `analytics-contract` |
| PostHog analytics verification / flags / release evidence | `posthog-analytics` + `analytics-contract` |
| Current public-web research / site map / crawl | `firecrawl-research` |
| Auth/secrets/privacy/trust boundaries | `security-boundary-review` |
| Risk-based checks | `quality-gates` |
| Execute checks and produce revision-bound evidence | `verification-loop` |
| Evaluate coding-partner reliability with observed trials | `agent-evaluation` |
| Focused code-path, silent-failure, tests or database review | `specialist-review` |
| Propose a verified lesson for durable review | `reviewed-learning` |
| Production readiness | `release-readiness` |
| Branch/release mechanics | `release-workflow` |
| Dead/unused code | `code-hygiene` |
| Dependency upgrades/advisories | `dependency-maintenance` |
| Measured optional compression | `headroom-pilot` |
| Project-specific durable guidance | `audio-book-library` |

| Smallest complete implementation / avoid over-building | `ponytail` |

## Fast-path rule

If the task clearly matches one row, load that skill directly. Use `task-routing` only when the outcome is broad or ambiguous.

For a focused visual defect, start with `frontend-verification` and the affected source/styles. Do **not** load Taste, UI/UX Pro Max, Impeccable or Motion unless the task actually changes visual direction or interaction design.
