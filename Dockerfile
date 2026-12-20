FROM node:24-bookworm-slim AS base

ENV NEXT_TELEMETRY_DISABLED=1 \
    APP_DB=/app/var/evidencija.sqlite
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -o node -g node /app /app/var

EXPOSE 3000

FROM base AS tooling

# better-sqlite3 may need to compile a native addon on the target architecture.
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -o node -g node /app/node_modules /app/generated /app/.next

USER node

FROM tooling AS development

COPY --chown=node:node . .
CMD ["sh", "-ec", "npm ci && exec npm run dev -- --hostname 0.0.0.0 --webpack"]

FROM tooling AS build

COPY --chown=node:node package.json package-lock.json prisma.config.ts ./
COPY --chown=node:node prisma ./prisma
COPY --chown=node:node lib/database-path.ts ./lib/database-path.ts
RUN npm ci

COPY --chown=node:node . .
# Next can open the database during build. Use a disposable, empty database.
RUN APP_DB=/tmp/fon-build.sqlite npm run build \
    && npm prune --omit=dev --ignore-scripts

FROM base AS production

ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/db ./db
COPY --from=build --chown=node:node /app/fixtures ./fixtures
COPY --from=build --chown=node:node /app/lib ./lib
COPY --from=build --chown=node:node /app/scripts ./scripts

USER node
CMD ["npm", "run", "start", "--", "--hostname", "0.0.0.0"]
