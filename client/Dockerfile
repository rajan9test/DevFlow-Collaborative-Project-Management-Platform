FROM node:22-bookworm-slim AS builder
WORKDIR /app

COPY package.json ./
COPY client/package.json ./client/package.json
COPY server/package.json ./server/package.json

# This repository intentionally does not commit a root lockfile yet.
RUN npm install --workspace=client --include-workspace-root=false --no-audit --no-fund

COPY client ./client
RUN npm run build --workspace=client

FROM nginxinc/nginx-unprivileged:stable-alpine AS production
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/client/dist /usr/share/nginx/html

USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/health || exit 1

CMD ["nginx", "-g", "daemon off;"]
