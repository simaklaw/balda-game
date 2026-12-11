# Балда на Hugging Face Spaces (Docker SDK): порт 7860, пользователь uid 1000 (node).
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /home/node/app

COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node shared/package.json shared/
COPY --chown=node:node server/package.json server/
COPY --chown=node:node client/package.json client/
RUN npm ci --no-audit --no-fund

COPY --chown=node:node shared/ shared/
COPY --chown=node:node server/ server/
COPY --chown=node:node client/public/dict/words.txt client/public/dict/words.txt

# Диск Space не постоянный: рейтинги живут до перезапуска (подключите Storage Bucket на /data, чтобы сохранять).
ENV PORT=7860 TRUST_PROXY=1 \
    PLAYERS_PATH=/tmp/data/players.json ACCOUNTS_PATH=/tmp/data/accounts.json
RUN mkdir -p /tmp/data && chown node:node /tmp/data
USER node
EXPOSE 7860
CMD ["npm", "run", "start", "--workspace", "server"]
