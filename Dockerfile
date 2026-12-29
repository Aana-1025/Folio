FROM node:22-bookworm-slim AS client
WORKDIR /build
COPY server/src/ /server/src/
COPY client/package*.json ./
RUN npm ci --ignore-scripts --no-fund
COPY client/ ./
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app/server
ENV NODE_ENV=production HOST=0.0.0.0 PORT=5000 DATABASE_PATH=/app/server/data/folio.sqlite
COPY server/package*.json ./
RUN npm ci --omit=dev --no-fund && mkdir -p data && chown node:node data
COPY --chown=node:node server/index.js ./
COPY --chown=node:node server/src ./src
COPY --from=client /build/dist /app/client/dist
USER node
EXPOSE 5000
CMD ["node", "index.js"]
