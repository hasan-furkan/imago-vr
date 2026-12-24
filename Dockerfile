FROM docker.io/library/node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
RUN chmod -R a+rX dist

FROM docker.io/nginxinc/nginx-unprivileged:1.27-alpine
# The mode is set here: the source may be checked out 0600, and nginx runs as uid 101.
COPY --chmod=0644 deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --chmod=0644 deploy/security-headers.conf /etc/nginx/security-headers.conf
COPY --from=build --chown=101:101 /app/dist /usr/share/nginx/html
EXPOSE 8080
