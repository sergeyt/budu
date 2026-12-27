# Production on one VPS

Caddy, Next.js, Postgres 18 and the Telegram bot run with
[`compose.yml`](./compose.yml). Only Caddy publishes ports (80, 443). The bot
calls the app over the Docker network; `/api/internal/*` and `/api/webhook/*`
return 404 from outside. A 2 vCPU / 4 GB server is the intended size.

## First deploy

1. In Cloudflare DNS for `budu.fyi`, add an `A` record for `@` with the server's
   IPv4 address and set it to **DNS only** (grey cloud), so Caddy can get its
   own certificate. Add an `AAAA` record only if the server answers on that
   IPv6 address. If you enable the Cloudflare proxy later, set the SSL/TLS mode
   to **Full (strict)**.
2. Allow inbound TCP 22, 80, 443 and UDP 443.
3. Install git and add swap, which `next build` may need on 4 GB:

   ```bash
   sudo apt update && sudo apt install -y git
   sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
   sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```

4. Clone the repository. `scripts/deploy.sh` expects `/root/budu`; check
   out the branch you want to run. Then install Docker.

   ```bash
   git clone https://github.com/sergeyt/budu.git /root/budu
   cd /root/budu
   ./dev.sh install-docker
   ```

5. Configure and start. Stop any other copy of the bot that uses the same
   token, or the two will conflict.

   ```bash
   cp deploy/.env.example deploy/.env && chmod 600 deploy/.env
   # edit deploy/.env
   docker compose -f deploy/compose.yml up -d --build
   docker compose -f deploy/compose.yml ps
   curl https://<DOMAIN>/api/ping   # {"ok":true,...}
   ```

   The web container applies database migrations each time it starts.

6. In BotFather, set the Mini App URL to `https://<DOMAIN>/tg`. In the Yandex
   OAuth app, set the redirect URI to
   `https://<DOMAIN>/api/auth/callback/yandex`.

## Everyday commands

[`dev.sh`](../dev.sh) in the repo root wraps Compose: `./dev.sh` builds and
starts, `./dev.sh restart` also re-reads `deploy/.env`, and there are `stop`,
`status` and `logs [service]`.

`./dev.sh super-admin <telegram_user_id>` makes that Telegram player a
super-admin, creating them if needed. `./dev.sh sql 'SELECT ...'` runs a query;
without one it opens `psql`, or reads SQL from stdin.

`./dev.sh prune` frees disk space, for example after a base image update. It
removes every image no container uses and all build cache, for all projects on
the host, so the next build is slower. Volumes, and so the data, are kept. Run
it after `up`, while the containers exist.

## Update Docker

`./dev.sh install-docker` also updates Docker Engine, Compose and Buildx. The
update can restart Docker, so expect a short outage, and check `./dev.sh status`
afterwards.

## Update

Take a backup first, because a new version may migrate the database.

```bash
deploy/backup.sh
git pull --ff-only
docker compose -f deploy/compose.yml up -d --build
```

`scripts/redeploy.sh` (and so `scripts/deploy.sh`) does the pull and
rebuild, but not the backup.

Rolling back the code does not roll back a migration. If the old version cannot
use the new schema, restore the backup taken before the update.

## Start with an empty database

Deletes all data, for example when the migrations were replaced by a new
`init`. Run on the server:

```bash
git pull --ff-only
./dev.sh reset-db
```

It builds the new version, takes a backup (skip with `--no-backup`), recreates
the database and starts the app, which applies the migrations. Afterwards sign
in and make yourself a super-admin again
([guide](../docs/superadmin-bot-guide.md)), then add places and link chats.

The backup only fits the version it was taken from. To go back, check out that
version, then run `deploy/restore.sh`.

## Backups

Set `BACKUP_DIR` to a directory on the attached volume, for example
`/mnt/HC_Volume_<id>/budu`, and create it. Set `BACKUP_REMOTE` to an
[rclone](https://rclone.org) destination outside this server (install `rclone`
and run `rclone config` once). The script never deletes remote copies.

```bash
deploy/backup.sh
```

Nightly, with `crontab -e` as a user that can run Docker:

```cron
30 2 * * * /root/budu/deploy/backup.sh >> /var/log/budu-backup.log 2>&1
```

Restore replaces all current data:

```bash
deploy/restore.sh /mnt/HC_Volume_<id>/budu/budu-<time>.dump
```

Rehearse a restore once before real players sign up. Keep a copy of
`deploy/.env` somewhere safe; it is not part of the backup.

## Changing Postgres major version

A new major image cannot read the old data directory. Take a backup, run
`docker compose -f deploy/compose.yml down`, remove the `budu_pgdata` volume,
change the image tag, start `db`, then restore.
