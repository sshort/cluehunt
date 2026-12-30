# Two images from one build:
#   runtime (cluehunt-web): the Vite app served by Caddy, which proxies /api/* to the API
#   api     (cluehunt-api): the Node API and its admin CLI (migrations, organisers, seed)
# Coolify's Traefik terminates TLS; both containers speak plain HTTP.
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The version on the About page (vite.config.ts). Both images must be given the same values to share this stage.
ARG APP_BUILD=
ARG APP_COMMIT=
# tsc + vite build → dist/ (includes public/sw.js, manifests, icons); esbuild → dist-server/
RUN npm test && npm run build && npm run build:server

FROM caddy:2-alpine AS runtime
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s CMD wget -qO- http://127.0.0.1/healthz || exit 1

# Bundled by esbuild with its dependencies, so no node_modules are needed.
FROM node:24-bookworm-slim AS api
WORKDIR /app
# Phase windows are local wall-clock times ("2026-06-20T14:00"); the server reads
# them in this zone. Override with TZ on the api service for a venue elsewhere.
ENV NODE_ENV=production PORT=3000 TZ=Europe/London
COPY --from=build /app/dist-server ./dist-server
# Example hunt files: New game → An example hunt, and `node dist-server/cli.js import hunts/… <slug>`.
COPY --from=build /app/hunts ./hunts
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "dist-server/main.js"]
