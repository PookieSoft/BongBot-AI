FROM node:24-slim AS builder

WORKDIR /app

COPY ./src /app/src
COPY ./package.json /app/package.json
COPY ./package-lock.json /app/package-lock.json
COPY ./tsconfig.json /app/tsconfig.json
COPY ./esbuild.config.mjs /app/esbuild.config.mjs
COPY ./.npmrc /app/.npmrc

RUN --mount=type=secret,id=NODE_AUTH_TOKEN \
    export NODE_AUTH_TOKEN=$(cat /run/secrets/NODE_AUTH_TOKEN) && npm ci

RUN npm run build
RUN mkdir -p /app/data

FROM gcr.io/distroless/nodejs24-debian13 AS release

WORKDIR /app

COPY --from=builder /app/dist /app/dist
COPY --from=builder /app/package.json /app/package.json
# chat history; mount a volume here to keep it when the container is replaced
COPY --from=builder /app/data /app/data

ENV NODE_ENV=production

CMD ["--no-deprecation", "--enable-source-maps", "/app/dist/standalone.js"]
