# syntax=docker/dockerfile:1.20
# check=error=true

FROM oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8 AS bun

FROM node:26.15.1-bookworm@sha256:46b1474ea201f33d5e7e48161021d9951de265d886ec0e638ebfb430ac3e84be AS build
ARG SOURCE_DATE_EPOCH=0
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
ENV SOURCE_DATE_EPOCH=${SOURCE_DATE_EPOCH}

# Keep workspace manifests in a stable layer so source changes reuse the install.
COPY package.json bun.lock vite.config.ts tsconfig.json ./
# Every manifest in the tree, at any depth. --parents keeps each one at its own
# path, so adding a package anywhere needs no change here. .dockerignore keeps
# node_modules out, which is what makes the recursive glob safe.
COPY --parents **/package.json ./
RUN --mount=type=cache,id=bun-install-cache,target=/root/.bun/install/cache \
  bun install --frozen-lockfile

COPY . .
ENV NODE_ENV=production \
  VARLOCK_TELEMETRY_DISABLED=1
RUN ./node_modules/.bin/vp run -t medusa#build

# The runtime stage carries the app alone, so the schema's @import(../../)
# would point outside it. `flatten` copies everything reachable into one
# directory and rewrites the paths. It resolves no values.
RUN cd apps/medusa && ../../node_modules/.bin/varlock flatten

FROM node:26.15.1-bookworm@sha256:46b1474ea201f33d5e7e48161021d9951de265d886ec0e638ebfb430ac3e84be AS production-deps
ARG SOURCE_DATE_EPOCH=0
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
ENV SOURCE_DATE_EPOCH=${SOURCE_DATE_EPOCH}

COPY package.json bun.lock vite.config.ts tsconfig.json ./
# Every manifest in the tree, at any depth. --parents keeps each one at its own
# path, so adding a package anywhere needs no change here. .dockerignore keeps
# node_modules out, which is what makes the recursive glob safe.
COPY --parents **/package.json ./
# A flat production tree avoids race-dependent links in Bun's isolated store.
# One filter covers the whole workspace dependency closure of the app
# transitively, so a new workspace package needs no edit here.
RUN --mount=type=cache,id=bun-install-cache,target=/root/.bun/install/cache \
  bun install --frozen-lockfile --omit dev --linker=hoisted --backend=copyfile \
    --filter medusa

# Cached packages can retain broader write bits from an earlier extraction.
# Remove those bits before BuildKit records the runtime dependency layer.
RUN find /app/node_modules -type f -exec chmod go-w '{}' +

# The server loads none of these. The bundler and esbuild serve `medusa build`,
# and the bundler brings archive tools along. Bun installs the rest because a
# dependency names each one as an optional peer.
RUN rm -rf \
  /app/node_modules/@esbuild \
  /app/node_modules/@mapbox/node-pre-gyp \
  /app/node_modules/@medusajs/bundler \
  /app/node_modules/@typescript \
  /app/node_modules/@vercel/nft \
  /app/node_modules/esbuild \
  /app/node_modules/tar \
  /app/node_modules/tsx \
  /app/node_modules/typescript \
  && find /app/node_modules/.bin -xtype l -delete

# Effect publishes its TypeScript source, declarations, and agent documentation
# beside the runtime. Keep JavaScript source maps for production stack traces.
RUN rm -rf \
  /app/node_modules/effect/AGENTS.md \
  /app/node_modules/effect/CLAUDE.md \
  /app/node_modules/effect/ai-docs \
  /app/node_modules/effect/src \
  && find /app/node_modules/effect/dist -type f \
    \( -name '*.d.ts' -o -name '*.d.ts.map' \) -delete

FROM node:26.15.1-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS runtime
# APP_ENV removes the development values from the contract, so a container that
# lacks a secret stops instead of signing with a public one.
ENV NODE_ENV=production \
  APP_ENV=production \
  HOST=0.0.0.0 \
  PORT=9000 \
  VARLOCK_TELEMETRY_DISABLED=1
WORKDIR /app
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

COPY --from=production-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/apps/medusa/package.json ./apps/medusa/package.json
# Workspace packages stay symlinks under the hoisted linker, so every link
# target's manifest and built output must exist here. The globs carry all of
# them, which keeps new packages edit-free. --parents mirrors the source
# stage's /app prefix onto /, so the copies land at /app/packages/*/.
COPY --parents --from=build --chown=node:node \
  /app/packages/*/package.json \
  /app/packages/*/dist \
  /
COPY --from=build --chown=node:node /app/apps/medusa/.medusa/server ./apps/medusa/.medusa/server
COPY --from=build --chown=node:node /app/apps/medusa/.env-flat/ ./apps/medusa/.medusa/server/

WORKDIR /app/apps/medusa/.medusa/server
EXPOSE 9000
USER node
# ENTRYPOINT, not CMD. A custom `command:` replaces CMD, and a Medusa started
# outside varlock evaluates medusa-config.ts with no ENV and exits.
ENTRYPOINT ["/app/node_modules/.bin/varlock", "run", "--"]
CMD ["/app/node_modules/.bin/medusa", "start"]
