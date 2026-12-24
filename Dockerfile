FROM docker.io/oven/bun:1-alpine AS dependencies
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

FROM dependencies AS build
COPY . .
RUN bun run build

FROM docker.io/oven/bun:1-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY package.json bun.lock drizzle.config.ts ./
COPY drizzle ./drizzle
COPY app/db ./app/db
EXPOSE 3000
CMD ["bun", "run", "start"]
