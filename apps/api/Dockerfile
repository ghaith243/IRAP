# Image de l'API. Construite depuis la racine du dépôt (voir docker-compose.yml).
FROM node:20-bookworm-slim

WORKDIR /app

# Dépendances d'abord (mieux mis en cache) : les package.json de tous les espaces de travail.
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund

COPY packages/shared packages/shared
COPY apps/api apps/api

ENV NODE_ENV=production
RUN mkdir -p /data/photos
EXPOSE 3000

WORKDIR /app/apps/api
CMD ["npx", "tsx", "src/index.ts"]
