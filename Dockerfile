# ==============================================================================
# Multi-stage Dockerfile for Library Management System on Railway
# ==============================================================================

# ------------------------------------------------------------------------------
# Stage 1: Build & Dependencies
# ------------------------------------------------------------------------------
FROM node:20-bookworm-slim AS builder

WORKDIR /app

# Install production dependencies cleanly using package-lock.json
COPY package*.json ./
RUN npm ci --omit=dev

# ------------------------------------------------------------------------------
# Stage 2: Minimal Production Runtime
# ------------------------------------------------------------------------------
FROM node:20-bookworm-slim AS runner

WORKDIR /app

# Ensure production environment
ENV NODE_ENV=production
ENV HOST=0.0.0.0

# Copy node_modules from builder stage
COPY --from=builder /app/node_modules ./node_modules

# Copy application source files matching new architecture
COPY package*.json ./
COPY server.js ./
COPY create-librarian.js ./
COPY backend ./backend
COPY database ./database
COPY frontend ./frontend

# Use non-root node user provided by the official Node.js image
USER node

# Expose container port (Railway sets process.env.PORT at runtime)
EXPOSE 3000

# Start production server
CMD ["node", "server.js"]
