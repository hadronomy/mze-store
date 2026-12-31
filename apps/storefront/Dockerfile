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
RUN ./node_modules/.bin/vp run --filter './packages/*' build \
  && ./node_modules/.bin/vp run -t storefront#build \
  && node tooling/ci/normalize-storefront-output.mjs \
    apps/storefront/.output "$SOURCE_DATE_EPOCH"

# The runtime stage carries the built output alone, so the schema's
# @import(../../) would point outside it. `flatten` copies everything
# reachable into one directory and rewrites the paths.
RUN cd apps/storefront && ../../node_modules/.bin/varlock flatten

# Bun's isolated install uses links. Resolve these before copying them alone.
# varlock starts the server, so it ships with it.
RUN mkdir -p /tmp/storefront-runtime/node_modules \
  && cp -aL apps/storefront/node_modules/react /tmp/storefront-runtime/node_modules/react \
  && cp -aL node_modules/varlock /tmp/storefront-runtime/node_modules/varlock

FROM node:26.15.1-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS node
RUN rm -rf /usr/local/bin/npm /usr/local/bin/npx /usr/local/include /usr/local/lib/node_modules

# Start from an empty image, because deleting npm on top of the Node image hides
# its files and still ships them. The copy leaves the base's ENV behind, and the
# value here is the same PATH.
FROM scratch AS runtime
COPY --from=node / /
ENV PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
# APP_ENV removes the development values from the contract, so a container that
# lacks a secret stops instead of signing with a public one.
ENV NODE_ENV=production \
  APP_ENV=production \
  HOST=0.0.0.0 \
  PORT=3001 \
  VARLOCK_TELEMETRY_DISABLED=1
WORKDIR /app

COPY --from=build --chown=node:node /app/apps/storefront/.output ./apps/storefront/.output
COPY --from=build --chown=node:node /tmp/storefront-runtime/node_modules ./node_modules
COPY --from=build --chown=node:node /app/apps/storefront/.env-flat/ ./apps/storefront/

WORKDIR /app/apps/storefront
EXPOSE 3001
USER node
# ENTRYPOINT, not CMD, so a custom `command:` still resolves the contract.
ENTRYPOINT ["node", "/app/node_modules/varlock/bin/cli.js", "run", "--"]
CMD ["node", ".output/server/index.mjs"]
