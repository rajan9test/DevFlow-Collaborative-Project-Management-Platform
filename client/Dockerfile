# Stage 1: Build the React frontend
FROM node:22-bookworm-slim AS build

WORKDIR /app

# Copy workspace manifests and lockfile
COPY package.json package-lock.json ./
COPY client/package.json ./client/package.json
COPY server/package.json ./server/package.json

# Install frontend dependencies
RUN npm ci --workspace=client --include-workspace-root=false

# Copy frontend source code
COPY client ./client

# Generate production frontend files
RUN npm run build --workspace=client


# Stage 2: Serve frontend using unprivileged Nginx
FROM nginxinc/nginx-unprivileged:alpine AS production

# Copy custom Nginx configuration
COPY client/nginx.conf /etc/nginx/conf.d/default.conf

# Copy production build from the previous stage
COPY --from=build --chown=nginx:nginx /app/client/dist /usr/share/nginx/html

EXPOSE 8080

# Check whether Nginx is serving the frontend
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/"]

CMD ["nginx", "-g", "daemon off;"]
