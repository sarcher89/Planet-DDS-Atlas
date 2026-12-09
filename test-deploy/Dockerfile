# The TESTING deployment (see README.md in this folder): the wiki plus a sign-in door, and git so the saved pages can be backed up to GitHub.
# Build from the repository root:  docker build -f test-deploy/Dockerfile -t wiki-test .
FROM node:22-slim

RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY . .

ENV NODE_ENV=production DATA_DIR=/data PORT=10000
RUN mkdir -p /data && chown -R node:node /data /app
USER node
EXPOSE 10000

CMD ["node", "test-deploy/start.mjs"]
