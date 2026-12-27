FROM node:26-slim AS builder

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

# Node comes from the builder, so its version is set once, where Dependabot can update it.
FROM gcr.io/distroless/cc-debian13:nonroot AS release

WORKDIR /app

COPY --from=builder /usr/local/bin/node /usr/local/bin/node
# Node 26 needs this library, which the image does not include.
COPY --from=builder /usr/lib/*-linux-gnu/libatomic.so.1 /usr/lib/
COPY --from=builder /app/dist /app/dist
COPY --from=builder /app/package.json /app/package.json

ENV NODE_ENV=production

ENTRYPOINT ["/usr/local/bin/node"]
CMD ["--no-deprecation", "--enable-source-maps", "/app/dist/standalone.js"]
