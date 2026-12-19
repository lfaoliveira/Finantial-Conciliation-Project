FROM node:24-alpine
WORKDIR /app
# openssl: required by the Prisma schema engine (migrations) on Alpine
RUN apk add --no-cache openssl && corepack enable
# ponytail: dev dependencies stay in the image because `prisma migrate deploy` runs at startup and the client is
# generated at install time. Evolution: a separate migration job and a multi-stage build with only prod deps.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile
COPY src ./src
USER node
EXPOSE 3040
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && node src/index.ts"]
