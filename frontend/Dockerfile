# Static frontend plus the same-origin /api proxy (docs/devops/home-server.md). Build context: frontend/.
FROM node:24-alpine AS build
WORKDIR /src
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# auto-deploy.sh runs git with umask 077, so files it checks out are 0600. Vite copies public/ with
# that mode and nginx (not root) then answers 403 for favicon, icons and manifest (#827).
RUN pnpm build && chmod -R a+rX dist

FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY csp.conf /etc/nginx/snippets/csp.conf
COPY --from=build /src/dist /usr/share/nginx/html
EXPOSE 80
