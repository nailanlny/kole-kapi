# Kole-Kapi application image. Used by docker-compose.yml.

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
RUN addgroup -S kole && adduser -S kole -G kole
COPY --from=build --chown=kole:kole /app/.next/standalone ./
COPY --from=build --chown=kole:kole /app/.next/static ./.next/static
# Migrations run on first use; the create-admin script runs with Node's built-in TypeScript support.
COPY --from=build --chown=kole:kole /app/migrations ./migrations
COPY --from=build --chown=kole:kole /app/scripts ./scripts
COPY --from=build --chown=kole:kole /app/src/server ./src/server
COPY --from=build --chown=kole:kole /app/src/domain ./src/domain
COPY --from=build --chown=kole:kole /app/src/db ./src/db
# The server bundles the database driver; the script needs its own copy. It has no dependencies.
COPY --from=deps --chown=kole:kole /app/node_modules/postgres ./node_modules/postgres
USER kole
EXPOSE 3000
CMD ["node", "server.js"]
