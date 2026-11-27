# Build context: repository root (the shop installs the TaskFlow SDK from sdk/ts).
FROM node:22-alpine AS build
WORKDIR /app
COPY sdk/ts ./sdk/ts
RUN cd sdk/ts && npm ci && npm run build && npm pack --silent
COPY examples/shop/package.json examples/shop/package-lock.json ./examples/shop/
RUN cd examples/shop && npm install --no-audit --no-fund
COPY examples/shop ./examples/shop
RUN cd examples/shop && npx next build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /app/examples/shop/.next/standalone ./
COPY --from=build /app/examples/shop/.next/static ./.next/static
COPY --from=build /app/examples/shop/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
