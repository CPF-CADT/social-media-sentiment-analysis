FROM oven/bun:1.4.5 AS runtime
FROM node:22.22.0-bookworm-slim AS build
COPY --from=runtime /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /web
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
ENV VITE_DATA_MODE=api VITE_API_BASE_URL=/api/v1
RUN bun run build
FROM nginx:1.28-alpine
COPY --from=build /web/dist /usr/share/nginx/html
HEALTHCHECK CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
