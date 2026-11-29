FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY mobile/package.json mobile/package-lock.json ./mobile/
RUN npm --prefix mobile ci

COPY . .

ENV EXPO_NO_TELEMETRY=1

EXPOSE 3001 8081
