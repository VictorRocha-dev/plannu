# Keycloak in production mode with the Plannu theme and the login link extension, already "built" (starts with --optimized).
# Follows https://www.keycloak.org/server/containers. Build contexts `theme` (auth-theme/), `web` and `api` (its Maven wrapper) are
# given by ../compose.yml. 26.8.4 (2026-12-21) fixes security issues of the 26.8.3 used in development.

# Both build stages make files that are the same on amd64 and arm64: they run on the machine's own architecture.
FROM --platform=$BUILDPLATFORM eclipse-temurin:25.0.5.1_2-jdk-alpine AS theme-build
RUN apk add --no-cache nodejs npm
WORKDIR /src/auth-theme
COPY --from=theme package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY --from=api mvnw /src/api/mvnw
COPY --from=api .mvn /src/api/.mvn
# By name, so a node_modules of the machine that builds never gets in.
COPY --from=theme index.html tsconfig.json tsconfig.node.json vite.config.ts ./
COPY --from=theme public public
COPY --from=theme scripts scripts
COPY --from=theme src src
# The theme uses the buttons, fields, colors and Yel of the site.
COPY --from=web src /src/web/src
COPY --from=web public/brand /src/web/public/brand
# globals.css also imports the styles of the documentation pages (a package of the site): the login has no use for them.
RUN mkdir -p /src/web/src/features/docs && : >/src/web/src/features/docs/docs.css
RUN chmod +x /src/api/mvnw && npm run build-keycloak-theme

FROM --platform=$BUILDPLATFORM quay.io/keycloak/keycloak:26.8.4 AS builder
# Same extension and checksum as infra/keycloak/Dockerfile.
ADD --chown=keycloak:keycloak \
    --checksum=sha256:4cce00336a0ea3ba31a946a1d81b03d43723a926e15f2b2786017b2f690f6a47 \
    https://repo1.maven.org/maven2/io/phasetwo/keycloak/keycloak-magic-link/0.104/keycloak-magic-link-0.104.jar \
    /opt/keycloak/providers/keycloak-magic-link.jar
COPY --from=theme-build --chown=keycloak:keycloak /src/auth-theme/dist_keycloak/plannu-login-theme.jar /opt/keycloak/providers/
# One server, so no cluster cache. Sessions are kept in the database and survive a restart.
ENV KC_DB=postgres KC_HEALTH_ENABLED=true KC_CACHE=local
RUN /opt/keycloak/bin/kc.sh build

FROM quay.io/keycloak/keycloak:26.8.4
COPY --from=builder /opt/keycloak/ /opt/keycloak/
ENV KC_DB=postgres KC_HEALTH_ENABLED=true KC_CACHE=local
ENTRYPOINT ["/opt/keycloak/bin/kc.sh"]
