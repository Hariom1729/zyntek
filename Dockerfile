FROM node:22-bookworm-slim AS build
WORKDIR /srv/zyntek
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ARG APP_URL
ENV APP_URL=$APP_URL
RUN npm run build
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["npm","run","start","--","--hostname","0.0.0.0"]
