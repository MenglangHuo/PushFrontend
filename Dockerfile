# ==========================================
# Multi-Stage Dockerfile for Bronx Push Notification Platform Frontend
# ==========================================

# Stage 1: Build Vue.js SPA natively on host architecture (output dist/ is arch-independent)
FROM --platform=$BUILDPLATFORM node:22-slim AS builder

# Enable corepack for pnpm support
RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

# Copy dependency and workspace configuration files first for layer caching
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml* ./

# Install dependencies (frozen lockfile for reproducible builds)
RUN pnpm install --frozen-lockfile

# Copy source code and build
COPY . .

# Build-time environment variables (defaults match .env.production; override via --build-arg)
ARG VITE_APP_ENV=production
ARG VITE_API_BASE_URL=/push-notifications/admin/api/v1
ARG VITE_ENABLE_MOCK_DATA=false
ENV VITE_APP_ENV=$VITE_APP_ENV
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_ENABLE_MOCK_DATA=$VITE_ENABLE_MOCK_DATA

RUN pnpm build

# Stage 2: Nginx Static SPA Server
FROM nginx:1.27-alpine

# Copy built static files from builder
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy standalone SPA Nginx configuration (host Nginx handles SSL & API/WS proxy)
COPY nginx.container.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
    CMD wget -qO- http://127.0.0.1:80/healthz >/dev/null 2>&1 || exit 1

CMD ["nginx", "-g", "daemon off;"]
