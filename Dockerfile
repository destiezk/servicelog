FROM node:22-alpine

WORKDIR /app

# Create persistent data directory owned by non-root node user
RUN mkdir -p /app/data/uploads && chown -R node:node /app

COPY --chown=node:node package.json ./
COPY --chown=node:node server ./server
COPY --chown=node:node public ./public

ENV NODE_ENV=production \
    PORT=3080 \
    HOST=0.0.0.0 \
    DATA_DIR=/app/data

USER node
EXPOSE 3080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3080/api/health || exit 1

CMD ["node", "--no-warnings", "server/index.js"]
