# The site: Next.js standalone output (https://nextjs.org/docs/app/api-reference/config/next-config-js/output), non root.
FROM node:24.24.0-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Public values, written into the pages at build time. Secrets are never build arguments: they come when the container starts.
ARG NEXT_PUBLIC_SITE_URL="" NEXT_PUBLIC_SOURCE_URL="" NEXT_PUBLIC_DEMO_URL="" NEXT_PUBLIC_MCP_URL="" NEXT_PUBLIC_THEME_COOKIE_DOMAIN=""
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
RUN npm run build

FROM node:24.24.0-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
RUN install -d -o node -g node .next/cache
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=6 \
  CMD wget -qO /dev/null http://127.0.0.1:3000/robots.txt
CMD ["node", "server.js"]
