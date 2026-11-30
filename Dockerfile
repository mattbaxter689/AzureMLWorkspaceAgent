ARG BUN_VERSION=1.4

#Install the dependencies as a builder
FROM oven/bun:${BUN_VERSION}-slim as deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

# Copy over information for the code to run
FROM oven/bun:${BUN_VERSION}-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY src ./src

# base image ships a "bun" user. Use that
USER bun
EXPOSE 3000
CMD ["bun", "run", "src/index.ts"]
