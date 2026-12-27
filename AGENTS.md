# AGENTS.md

Behavioral guidelines for AI agents working in **budu**. Merge with
project-specific instructions in `.cursor/rules/` or user rules as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial
tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:

- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them — don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes,
simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:

- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it — don't delete it.

When your changes create orphans:

- Remove imports/variables/functions that **your** changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:

- "Add validation" → write tests for invalid inputs, then make them pass
- "Fix the bug" → write a test that reproduces it, then make it pass
- "Refactor X" → ensure tests pass before and after

For multi-step tasks, state a brief plan:

```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it
work") require constant clarification.

When you finish, report what changed, which checks you ran and their outcome,
and which you skipped. Report failures that existed before your change
separately from new ones.

---

## 5. Project Overview

**budu** is an event-registration app for table-tennis clubs.

| Area | Stack |
| --- | --- |
| Web app | Next.js 16 (App Router), React 19, Chakra UI v3, next-intl |
| Data | Prisma 7 + Postgres; schema in `prisma/schema.prisma` |
| Auth | NextAuth v5, database sessions, Russian OAuth providers |
| Bot | Deno 2 + grammY in `bot/` — **no direct Postgres access** |
| Tooling | Biome (lint/format), Vitest (Next), Deno test (bot), Sentry |

The Telegram bot talks to the Next app over
`/api/internal/bot/*` (Bearer `BOT_INTERNAL_TOKEN`). Business logic lives in
`lib/bot/*` on the Next side; the bot is a thin HTTP client + Telegram UI.

See `README.md`, `bot/README.md`, and `TODO.md` for milestones and env vars.

Plans live in the git-ignored `private/` folder. If it exists, read
`private/LAUNCH_PLAN.md` for current priorities and tie work to one of its
items. This repo is public: never copy pricing, partner, club, or unfixed
security details from `private/` into tracked files, commits, or PRs.

## 6. Code Style (Next.js app)

**Follow Biome** (`biome.json`). Run `pnpm lint` before finishing.

- **Block statements:** always use braces for `if`/`else`/`for`/`while`
  (`useBlockStatements`).
- **Quotes & indent:** 2 spaces, double quotes — match the surrounding file.
- **Imports:** use path aliases (`@/lib/…`, `@/components/…`, `@/ui/…`,
  `@/types/…`). Import types from where they are defined (`types/model.ts`,
  `lib/validation.ts`), not from re-exporters.
- **UI:** Chakra primitives from `@chakra-ui/react`; shared wrappers from
  `@/ui/index` (`Button`, `Heading`, `Input`, `Text`, `toast`, …).
- **Client components:** `"use client"` at the top when needed; prefer
  server components for data fetching in `app/`.
- **API routes:** wrap handlers with `errorMiddleware` from `lib/error.ts`;
  throw from the `errors` catalog rather than ad-hoc `Response` objects.
  Validate bodies with Zod schemas from `lib/validation.ts`.
- **Bot internal routes:** use `botRoute` from `lib/bot-api-route.ts`
  (adds `requireBotInternalToken`).
- **Mini App routes:** use `requireTelegramInitData` from
  `lib/tg-api-auth.ts`.
- **Typed client:** browser mutations go through `lib/api.ts`, not raw
  `fetch` in components.
- **Data fields:** snake_case, the same in Postgres, Prisma, API JSON, DTOs and
  Zod schemas (`start_at`, `place_id`). Variables, function parameters and
  React props stay camelCase: `{ place_id: placeId }`. `Account`, `Session`
  and `User.emailVerified` keep the camelCase names Auth.js expects and are
  mapped to snake_case columns.
- **Strings:** user-facing text goes through `messages/` (web) and
  `bot/messages/` (bot); keep keys matching across locales.
- **Comments:** only for non-obvious business logic; code should read clearly
  on its own.

## 7. Architecture Conventions

**Registration & capacity**

- FSM in `lib/registration.ts`; Postgres advisory lock per event in
  `lib/locks.ts`. Keep these invariants intact when touching sign-up flow.
- `(user_id, event_id)` is unique. Waitlist promotion follows sign-up order and
  happens once per freed place.
- Web, bot, and Mini App must apply the same rules (capacity, window, event
  status) and show the same result. A repeated tap returns the current status;
  cancelling is always a separate, explicit action.

**Identity & access**

- Take the acting user from the web session, verified `initData`, or the
  internal bot API. Never trust a user id sent by a browser.
- `User.telegram_user_id` identifies a Telegram player on every surface.
  Usernames and display names are for presentation only. Resolve conflicts
  through the account-linking flow, keeping registrations and permissions.
- Check admin rights on the server against the resource's own venue. Test both
  an allowed request and a denied one from another venue's admin.
- Select only the user fields a response needs. Never return whole `User`
  rows, and keep tokens and personal data out of logs.
- Password login is for local and test environments only.

**Time & templates**

- Template time helpers live in `lib/templates.ts` (Luxon, IANA timezones on
  `Place`). The bot mirrors this in `bot/src/services/time.ts` — if you
  change one side, update the other and its tests.

**Notifications**

- Channel resolution: event → template → place (`lib/notifications/effectiveChannels.ts`).
- Send only after the transaction commits. Outbound sends are fire-and-forget;
  never block the user request on them, and a failed send never undoes a
  registration.

**Errors**

- Extend `errors` in `lib/error.ts` for new HTTP error shapes; don't scatter
  status codes across routes.

**Schema changes**

- Edit `prisma/schema.prisma`, add a migration, update seed/fixtures if
  needed. Never hand-edit applied migration SQL unless you know why.
- Test the migration on a clean database and as an upgrade from the previous
  schema. Note the deploy and recovery steps when you hand off.

## 8. Telegram Bot (`bot/`)

Separate Deno project; excluded from root `tsconfig.json` and Biome.

- Entry: `bot/src/main.ts` — long-polling when `BOT_PUBLIC_URL` unset; webhook
  auto-registered on startup when set.
- Config: `bot/src/config.ts` — reads `bot/.env` (+ parent `.env` in dev).
- Deploy: `bot/Dockerfile`, `deploy/compose.yml`, [`deploy/README.md`](deploy/README.md).
- HTTP client: `bot/src/api/*` → `/api/internal/bot/*`.
- Handlers: `bot/src/handlers/*`; Telegram-facing logic in
  `bot/src/services/*`.
- i18n: `bot/messages/{en,ru}.json` + `bot/src/i18n.ts`.

After bot changes:

```bash
cd bot && deno task check && deno task test
```

Shared behavior (time, registration rules) must stay aligned with `lib/`.
When logic can't be shared over HTTP, keep mirrored test suites in sync.

## 9. Verification

Run what your change touches:

| Change | Command |
| --- | --- |
| Next app logic / UI | `pnpm exec tsc --noEmit && pnpm test` |
| API routes, permissions, concurrency | `pnpm test:integration:local` |
| Web flows (sign-in, calendar, registration, admin) | `pnpm test:e2e:local` |
| Lint / format | `pnpm lint` |
| Bot | `cd bot && deno task check && deno task test && deno lint && deno fmt --check src/ tests/` |
| Telegram flows | Manual run in a test chat, following `docs/bot-test-plan.md` |
| Schema | `pnpm exec prisma validate`, then `pnpm db:migrate` (dev DB) |

Unit tests (`pnpm test`) need no database. Integration tests spin up Postgres
18 via Docker (`scripts/test-integration.sh`). E2E also needs Docker, plus
`pnpm exec playwright install chromium` once.

Only add tests when they cover real behavior the user cares about — not
trivial assertions.

## 10. Git & Files

- When renaming tracked files, use `git mv` to preserve history.
- Don't commit, push, open PRs, deploy, or contact clubs and partners unless
  the user asks.
- Use a separate database, bot token, and test chat for trial migrations and
  announcements, never production ones.
- Don't commit secrets (`.env`, tokens). Warn if asked to commit them.

---

**These guidelines are working if:** diffs stay focused, tests pass before
hand-off, and clarifying questions come before implementation rather than
after mistakes.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
