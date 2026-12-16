# API pro Cloud Run. Build z kořene repa (potřebuje docs/legal pro šablonu smlouvy):
#   docker build -f apps/api/Dockerfile -t topwebster-api .
FROM node:22-slim AS build
WORKDIR /app/apps/api
COPY apps/api/package.json apps/api/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY apps/api/tsconfig.json ./
COPY apps/api/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
ENV NODE_ENV=production PORT=8080
WORKDIR /app/apps/api
COPY --from=build /app/apps/api/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./dist
COPY apps/api/package.json ./
COPY apps/api/db ./db
COPY docs/legal /app/docs/legal
USER node
EXPOSE 8080
CMD ["node", "dist/index.js"]
