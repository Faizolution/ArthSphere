FROM node:22-alpine AS base

WORKDIR /app

# Install production dependencies deterministically
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy backend source
COPY . .

RUN addgroup -S arthsphere && adduser -S arthsphere -G arthsphere \
  && chown -R arthsphere:arthsphere /app

USER arthsphere

EXPOSE 3002

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3002/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npm", "start"]
