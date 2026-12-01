# Base images pinned to a minor version (not a digest): patch releases with security fixes still
# arrive on rebuild, but a new major/minor - or a new Alpine release underneath - never does.
FROM node:22.23-alpine3.24 AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# The unprivileged variant of the official nginx image: runs as uid 101 instead of root, so it
# listens on 8080 (see nginx.conf.template) and docker-compose.app.yml maps to that port.
FROM nginxinc/nginx-unprivileged:1.31-alpine3.24

COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY nginx-security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --chmod=755 docker-entrypoint.d/15-trusted-proxies.sh /docker-entrypoint.d/15-trusted-proxies.sh

EXPOSE 8080

# Checks both nginx itself and the reverse-proxied path to the backend (/api/v1/health via
# nginx.conf.template's location /api/) in one command - the same path the browser actually uses,
# so this also catches a broken proxy config or a dead backend, not just a dead nginx.
#
# 127.0.0.1, never `localhost`: getaddrinfo orders ::1 ahead of 127.0.0.1 per RFC 6724 (precedence
# 50 vs 35) regardless of /etc/hosts order, and busybox wget connects to the first address only
# instead of trying the rest. `listen 8080;` binds IPv4 only, so `localhost` here is a guaranteed
# connection-refused on every install - reported unhealthy while the app served fine.
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:8080/ && wget -q -O /dev/null http://127.0.0.1:8080/api/v1/health
