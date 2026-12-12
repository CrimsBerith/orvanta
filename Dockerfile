FROM node:22-alpine
ENV NODE_ENV=production PORT=3000
WORKDIR /app
# Install the dependency graph committed in package-lock.json.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY src ./src
COPY migrations ./migrations
COPY public ./public
RUN chown -R node:node /app
USER node
EXPOSE 3000
# Run node directly so it receives SIGTERM from the container runtime and can shut down cleanly.
CMD ["node", "src/server.js"]
