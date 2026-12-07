FROM node:24-bookworm-slim
WORKDIR /bench
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
CMD ["node", "bench.mjs"]
