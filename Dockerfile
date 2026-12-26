# TOMO 独立部署镜像：app（Bun）+ Postgres + Caddy（见 docker-compose.yml）
# 构建用 standalone/package.json（公开 npm 依赖），不依赖 Muse 的
# @hatch/space-sdk：standalone/build.mjs 把 SDK/schema 换成独立替身与 Postgres 版。
FROM oven/bun:1.3 AS build
WORKDIR /app
COPY standalone/package.json ./package.json
RUN bun install
COPY . .
RUN bun ./standalone/build.mjs

FROM oven/bun:1.3-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV AUTH_MODE=account
ENV PORT=3000
ENV BLOB_DIR=/app/blobs
ENV CLIENT_DIST=/app/client/dist
COPY --from=build /app/client/dist ./client/dist
COPY --from=build /app/standalone/dist ./standalone/dist
VOLUME ["/app/blobs"]
EXPOSE 3000
CMD ["bun", "run", "standalone/dist/main.js"]
