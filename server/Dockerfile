# Собирается из корня репозитория: docker compose -f server/docker-compose.yml build
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium fonts-liberation fonts-noto-color-emoji ca-certificates tzdata \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev
COPY *.js ./
COPY server/*.js server/entrypoint.sh server/
ENV CYBERSITE_DATA=/data CHROME_PATH=/usr/bin/chromium NODE_ENV=production
ENTRYPOINT ["/app/server/entrypoint.sh"]
CMD ["start"]
