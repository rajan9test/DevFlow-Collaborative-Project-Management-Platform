FROM node:22-bookworm-slim AS builder
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY package.json ./
COPY server/package.json ./server/package.json
COPY client/package.json ./client/package.json

# Install the server workspace without relying on an uncommitted package-lock.json.
RUN npm install --workspace=server --include-workspace-root=false --no-audit --no-fund

COPY server/prisma ./server/prisma
COPY server/src ./server/src

RUN DATABASE_URL=postgresql://build:build@127.0.0.1:5432/devflow?schema=public npm run db:generate --workspace=server
RUN npm run check --workspace=server

FROM builder AS migrator
WORKDIR /app/server
USER node
CMD ["../node_modules/.bin/prisma", "migrate", "deploy"]

FROM builder AS production-deps
RUN npm prune --omit=dev --workspace=server --include-workspace-root=false

FROM node:22-bookworm-slim AS production
ENV NODE_ENV=production
ENV PORT=5000
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY --from=production-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=production-deps --chown=node:node /app/server ./server
RUN mkdir -p /app/server/uploads && chown node:node /app/server/uploads

WORKDIR /app/server
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
