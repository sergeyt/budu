# Telegram bot & notifications

## Architecture

```
Telegram users / channels
        │
        ▼
   Deno bot (grammY)          bot/src/
        │  HTTP Bearer
        ▼
   Next.js /api/internal/bot/*  →  lib/bot/*  →  Prisma / Postgres
        │
        ▼
   Mini App /tg/events/[id]     initData auth via /api/tg/events/[id]
```

The bot handles Telegram updates (commands, callback buttons, cron). All
database access goes through the Next internal API — see
[`bot/README.md`](../bot/README.md) for routes and env vars.

## Local setup

1. **Next app** — in `.env.local`:

   ```bash
   BOT_INTERNAL_TOKEN=...        # ≥16 chars, shared with bot
   TELEGRAM_BOT_TOKEN=...        # @BotFather; also used for Mini App auth
   TELEGRAM_LINK_SECRET=...      # signs one-time link codes
   NEXT_PUBLIC_TELEGRAM_BOT_USERNAME=YourBot  # web sign-in deep link
   AUTH_URL=http://localhost:3000
   ```

2. **Bot** — `cd bot && cp .env.example .env`, match the secrets above, then
   `deno task dev` (long-polling; drops any active webhook automatically).

3. **Link a chat** — add the bot to the group and send `/link` as a place
   admin; `/link <part of name>` searches the places you manage. For a channel
   or an anonymous admin, a super-admin generates a code in the web UI:
   `/link <code>`. Linked chats are listed at `/admin/places/<id>/chats`; public
   ones are also shown in the place info. After a group gets a username or
   becomes a supergroup, send `/link` again.

4. **Templates** — `/admin/places/<id>/templates` or bot DM `/new_template`.

5. **Announce** — wait for cron (~1 min) or `/announce_next` in the linked chat.

## Key flows

| Flow | Entry |
| --- | --- |
| Web sign-in (magic link) | Site → `t.me/<bot>?start=login` → bot DM URL → `/api/auth/telegram-login` |
| Web sign-in from an event | Site → `t.me/<bot>?start=login_<eventId>` → same link, returns to the event |
| Link Telegram to an existing OAuth web account | `POST /api/me/telegram-link` → DM `/link_account <code>` (for when OAuth providers are re-enabled) |
| Register from announcement | Tap ✅ / ⏳ under the live message |
| Register from DM | `t.me/<bot>?start=ev_<eventId>` |
| Full participant list | Tap **📋 List** (Telegram Mini App) |
| Book a table | `/book` in a private chat, or **Booking** in the Mini App |
| Own bookings and events | `/my` in a private chat, or **My bookings** in the Mini App |
| Read templates | `/templates` in a linked chat |
| Place calendar (public web page) | `/calendar` in a linked chat → `/places/<id>/calendar` |
| Unlink chat | `/unlink <code>` |

Registration opens **24 hours before** event start and closes at start time
(same rule on web and bot).

## Announcements

- Posted at `start_at − announce_offset_minutes` (default 24h; per-template)
- One live message per channel — edits in place, stored in `Event.announcements`
- Channel resolution: **event** overrides **template** overrides **place**
  ([`lib/notifications/effectiveChannels.ts`](../lib/notifications/effectiveChannels.ts))

The bot must be a channel admin with **Post Messages** and **Edit Messages**.

## Mini App

- Page: `/tg/events/[id]` — event, participants, sign-up and cancel (ru/en,
  from the player's Telegram language)
- Page: `/tg/calendar?place=<id>` — a place's events from today on, by day.
  `/calendar` in a private chat and the place menu in `/admin` open it
- Admins of the event's place and super-admins can also edit the title,
  description, start time and number of places, or cancel the event with a reason. They are
  recognised by their Telegram account, so a website-only admin must run
  `/link_account` first
- API, with header `X-Telegram-Init-Data`: `GET /api/tg/calendar`,
  `GET` and `PATCH /api/tg/events/[id]`, `POST /api/tg/events/[id]/cancel`,
  `POST` and `DELETE /api/tg/events/[id]/register`
- Validation: [`lib/telegramInitData.ts`](../lib/telegramInitData.ts)

Telegram allows direct Mini App buttons only in private chats. To open the
list from groups and channels, create an app with @BotFather (`/newapp`) whose
URL is `<public URL>/tg`, then set its short name as `MINI_APP_SHORT_NAME` in
the bot. Without it, **📋 List** in a group sends the list by DM.

Set `WEB_APP_BASE_URL` in the bot if the public URL differs from
`API_BASE_URL` (production).

## Web registration notifications

After a web register/unregister, event edit, or cancellation,
[`lib/notifications/announcements.ts`](../lib/notifications/announcements.ts)
edits the message the bot already posted. Rendering is shared with the bot
([`packages/api-client/src/announcement.ts`](../packages/api-client/src/announcement.ts)),
and the bot stores each message's buttons in `Event.announcements` so the web
app can keep them. Other channels (MAX) get a new message per sign-up change.
A player promoted from the waitlist also gets a private message
([`lib/notifications/promotion.ts`](../lib/notifications/promotion.ts)) if they
have started the bot. Work runs after the response and never fails the user's request.

When an admin changes the start time, the event's channels get a message with
the old and new time, and so does everyone signed up or waiting who has started
the bot ([`lib/notifications/moved.ts`](../lib/notifications/moved.ts)). Nothing
is sent while nobody has signed up and nothing has been announced.

A cancellation goes to the same people, with the reason.

Legacy [`app/api/webhook/telegram`](../app/api/webhook/telegram/route.ts) may
still exist for link/unlink during migration; the Deno bot is the primary
Telegram entry point.

## Production

The Next app, Postgres and the bot run together with Docker Compose. The bot
polls Telegram. Details: [`deploy/README.md`](../deploy/README.md).

Both apps need the same `BOT_INTERNAL_TOKEN` and `TELEGRAM_LINK_SECRET`.

Manual test plan: [`bot-test-plan.md`](bot-test-plan.md). Super-admin
place/templates smoke: [`superadmin-bot-guide.md`](superadmin-bot-guide.md).
Account linking: [`telegram-user-linking-plan.md`](telegram-user-linking-plan.md).
