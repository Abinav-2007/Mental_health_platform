# syntax=docker/dockerfile:1
# Flutter has no Alpine build. This stage makes only static files, so it always runs natively.
FROM --platform=$BUILDPLATFORM debian:bookworm-slim AS web
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git unzip && rm -rf /var/lib/apt/lists/*
# Same version as .github/workflows/ci.yml.
ARG FLUTTER_VERSION=3.50.4
RUN --mount=type=secret,id=ca,required=false \
    if [ -f /run/secrets/ca ]; then cp /run/secrets/ca /usr/local/share/ca-certificates/build.crt && update-ca-certificates; fi; \
    git clone -q --depth 1 -b $FLUTTER_VERSION https://github.com/flutter/flutter /opt/flutter && /opt/flutter/bin/flutter precache --web --no-android --no-ios --no-linux
ENV PATH=/opt/flutter/bin:$PATH
WORKDIR /app/flutter_app
COPY flutter_app/pubspec.yaml flutter_app/pubspec.lock ./
RUN flutter pub get
COPY flutter_app ./
COPY scripts/build-web.sh /app/scripts/
# The patient app for / and the staff app for /staff/.
RUN OUT=/out /app/scripts/build-web.sh

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# Optional corporate/proxy CA for npm (unused on a normal laptop).
RUN --mount=type=secret,id=ca,required=false \
    if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; \
    npm ci --no-audit --no-fund
COPY . .
RUN npx tsc -p tsconfig.server.json && cp -r server/db/migrations dist/server/server/db/

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY package.json package-lock.json ./
RUN --mount=type=secret,id=ca,required=false \
    if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; \
    npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=web /out/web ./dist/web
COPY --from=web /out/staff ./dist/staff
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "dist/server/server/index.js"]
