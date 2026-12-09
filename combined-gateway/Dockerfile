# Railway gateway uses an explicit service-specific Dockerfile path from repository root.
FROM node:22-bookworm-slim AS deps
WORKDIR /build
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git openssh-client && rm -rf /var/lib/apt/lists/*
RUN git config --global url."https://github.com/".insteadOf "ssh://git@github.com/" && git config --global --add url."https://github.com/".insteadOf "git@github.com:"
FROM deps AS web
WORKDIR /build/web
COPY web-gateway/package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY web-gateway/*.mjs ./
COPY web-gateway/tests ./tests
RUN npm test
FROM deps AS byon
WORKDIR /build/byon
COPY byon-gateway/package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY byon-gateway/*.mjs ./
COPY web-gateway/validation.mjs web-gateway/wa-version.mjs ./
COPY byon-gateway/tests ./tests
RUN npm test
FROM deps AS combined-tests
WORKDIR /build/combined
COPY combined-gateway/*.mjs ./
COPY combined-gateway/tests ./tests
RUN node --test tests/*.test.mjs && node --check supervisor.mjs && touch /combined-tests-passed
FROM node:22-bookworm-slim
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates gosu tini && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 1001 byon && useradd --uid 1001 --gid 1001 --no-create-home --shell /usr/sbin/nologin byon \
    && mkdir -p /data/auth /app/web /app/byon /app/combined
COPY --from=web /build/web/node_modules /app/web/node_modules
COPY --from=web /build/web/*.mjs /app/web/
COPY --from=byon /build/byon/node_modules /app/byon/node_modules
COPY --from=byon /build/byon/*.mjs /app/byon/
COPY --from=combined-tests /combined-tests-passed /app/combined-tests-passed
COPY combined-gateway/environment.mjs combined-gateway/supervisor.mjs /app/combined/
COPY --chmod=0755 combined-gateway/entrypoint.sh /usr/local/bin/combined-entrypoint
RUN sed -i 's/\r$//' /usr/local/bin/combined-entrypoint && sh -n /usr/local/bin/combined-entrypoint
WORKDIR /app/combined
EXPOSE 9029 9039
ENTRYPOINT ["/usr/local/bin/combined-entrypoint"]
