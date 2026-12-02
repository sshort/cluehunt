# Cluehunt web: build the Vite app, then serve dist/ with Caddy.
# Coolify's Traefik terminates TLS; this container speaks plain HTTP on :80.
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm test && npm run build   # tsc + vite build → dist/ (includes public/sw.js, manifests, icons)

FROM caddy:2-alpine AS runtime
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s CMD wget -qO- http://127.0.0.1/healthz || exit 1
