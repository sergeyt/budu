# Next.js web app (production and e2e compose). Build context: repo root.
FROM node:26-trixie-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

FROM base AS pnpm
# Keep in step with packageManager in package.json.
ARG PNPM_VERSION=12.31.0
RUN npm install -g "pnpm@${PNPM_VERSION}"

FROM pnpm AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY prisma prisma
COPY prisma.config.ts ./
# prisma.config.ts requires DATABASE_URL at load time; unused during generate.
ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build
# The cache mounts survive between builds, so a redeploy reuses earlier work.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
  pnpm install --frozen-lockfile --store-dir=/pnpm/store

FROM pnpm AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages ./packages
COPY . .
ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build
# NEXT_PUBLIC_* values are inlined into the build. Password login stays off
# unless a test stack asks for it.
ARG NEXT_PUBLIC_PASSWORD_LOGIN
ARG NEXT_PUBLIC_BOOKING_ADMIN_EDIT_TIMES
ARG NEXT_PUBLIC_TELEGRAM_BOT_USERNAME
ENV NEXT_STANDALONE=1
RUN --mount=type=cache,id=next-cache,target=/app/.next/cache \
  pnpm exec prisma generate && pnpm build

# The standalone server has no Prisma CLI, so migrations get their own install,
# at the versions the app was built with.
FROM builder AS migrate-versions
RUN node -p "['prisma', 'dotenv'].map((n) => n + '@' + require('./node_modules/' + n + '/package.json').version).join(' ')" > /versions

FROM base AS migrate
WORKDIR /migrate
COPY --from=migrate-versions /versions /versions
RUN npm install --no-audit --no-fund $(cat /versions)

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
# Docker sets HOSTNAME to the container id; the server must listen on all addresses.
ENV HOSTNAME=0.0.0.0
COPY --from=migrate /migrate /migrate
COPY prisma.config.ts /migrate/
COPY prisma /migrate/prisma
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
EXPOSE 3000
CMD ["sh", "-c", "(cd /migrate && node_modules/.bin/prisma migrate deploy) && exec node server.js"]
