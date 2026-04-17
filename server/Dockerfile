# syntax=docker/dockerfile:1.7
# ─────────────────────────────────────────────────────────────
# ALREADY Server — Multi-stage Dockerfile
# ─────────────────────────────────────────────────────────────
# Stage 1: deps   — install + freeze
# Stage 2: build  — compile TypeScript → dist/
# Stage 3: runner — slim runtime image
# ─────────────────────────────────────────────────────────────

ARG NODE_VERSION=20

# ────────── deps ──────────
FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && cp -r node_modules /app/node_modules_prod
RUN npm ci

# ────────── build ──────────
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY tsconfig.json ./
COPY src ./src
RUN ./node_modules/.bin/tsc --outDir dist

# ────────── runner ──────────
FROM node:${NODE_VERSION}-alpine AS runner
ENV NODE_ENV=production \
    PORT=3001

# Needed for healthcheck (wget is present in alpine by default)
RUN apk add --no-cache tini curl ca-certificates && \
    addgroup -S already && adduser -S already -G already

WORKDIR /app

COPY --from=deps  --chown=already:already /app/node_modules_prod ./node_modules
COPY --from=build --chown=already:already /app/dist ./dist
COPY --from=build --chown=already:already /app/src/db/migrations ./dist/db/migrations
COPY --chown=already:already package.json ./

USER already
EXPOSE 3001

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD curl -sf http://localhost:3001/api/health || exit 1

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/index.js"]
