# Stage 1: Build Frontend
FROM node:16 as frontend-builder
WORKDIR /app

# Copy tree source code and build it
COPY tree ./tree
WORKDIR /app/tree
RUN yarn install && yarn compile

# Copy vite source code and build it
COPY vite ./vite
WORKDIR /app/vite
# Linking local dependency manually if needed, but yarn should handle file: protocol if path exists
RUN yarn install && yarn build

# Stage 2: Build Backend
FROM node:16 as backend-builder
WORKDIR /app

COPY server ./server
WORKDIR /app/server
# Install all dependencies (including dev) to compile TS
RUN yarn install
# Build the server (compiles TS to JS in server/ directory)
RUN yarn build:web

# Stage 3: Runtime
FROM node:16-slim
WORKDIR /app

# Install production dependencies
COPY --from=backend-builder /app/server/package.json ./
COPY --from=backend-builder /app/server/yarn.lock ./
RUN yarn install --production

# Copy compiled backend code
# The compiled code is in /app/server/server (due to outDir: "server")
COPY --from=backend-builder /app/server/server ./dist/server

# Copy compiled frontend code to public directory
COPY --from=frontend-builder /app/vite/dist ./public

# Expose the port
EXPOSE 8080

# Set environment variables
ENV PORT=8080
ENV NODE_ENV=production

# Start the web server
CMD ["node", "dist/server/web-server.js"]
