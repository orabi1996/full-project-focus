# ==============================================================================
# MADARX ENTERPRISE WORKFORCE PLATFORM
# PRODUCTION MULTI-STAGE DOCKERFILE
# ==============================================================================

# ------------------------------------------------------------------------------
# Stage 1: Base Alpine Environment
# ------------------------------------------------------------------------------
FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat
WORKDIR /app

# ------------------------------------------------------------------------------
# Stage 2: Install Build Dependencies
# ------------------------------------------------------------------------------
FROM base AS deps
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --prefer-offline --no-audit

# ------------------------------------------------------------------------------
# Stage 3: Build Application
# ------------------------------------------------------------------------------
# Build target note (Cloudflare Workers vs Node.js container):
# - `@lovable.dev/vite-tanstack-config` defaults Nitro to the `cloudflare-module`
#   preset for Cloudflare Workers deployments (`wrangler deploy`), which emits a
#   Worker fetch module instead of a standalone Node HTTP listener.
# - For Docker / Kubernetes Node.js deployments, build with `NITRO_PRESET=node-server`
#   so `.output/server/index.mjs` starts a standalone HTTP server on `PORT`.
FROM base AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ARG NITRO_PRESET=node-server
ENV NODE_ENV=production \
    NITRO_PRESET=${NITRO_PRESET}
RUN npm run build

# ------------------------------------------------------------------------------
# Stage 4: Production Runner (Minimal, Non-Root)
# ------------------------------------------------------------------------------
FROM node:22-alpine AS runner
WORKDIR /app

RUN apk add --no-cache curl \
    && addgroup --system --gid 1001 nodejs \
    && adduser --system --uid 1001 madarx

# Copy compiled standalone Nitro Node output (built with NITRO_PRESET=node-server)
COPY --from=builder --chown=madarx:nodejs /app/.output ./.output

USER madarx

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    NITRO_PORT=3000 \
    NITRO_HOST=0.0.0.0

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://localhost:3000/api/health || exit 1

CMD ["node", ".output/server/index.mjs"]
