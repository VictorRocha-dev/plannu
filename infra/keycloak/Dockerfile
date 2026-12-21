# Keycloak with the passwordless e-mail link extension. The extension is downloaded from Maven Central here,
# never committed: it is under the Elastic License 2.0, not the project's license.
# The login theme (auth-theme/) is mounted into /opt/keycloak/providers by docker-compose.yml in development.
FROM quay.io/keycloak/keycloak:26.8.3

# io.phasetwo.keycloak:keycloak-magic-link 0.104, built for Keycloak 26.8.3. The checksum pins the exact file.
ADD --chown=keycloak:keycloak \
    --checksum=sha256:4cce00336a0ea3ba31a946a1d81b03d43723a926e15f2b2786017b2f690f6a47 \
    https://repo1.maven.org/maven2/io/phasetwo/keycloak/keycloak-magic-link/0.104/keycloak-magic-link-0.104.jar \
    /opt/keycloak/providers/keycloak-magic-link.jar

# The Plannu login and e-mail theme, built from auth-theme/ (npm run build-keycloak-theme) and passed in by
# docker-compose.yml as the `theme` build context.
COPY --from=theme --chown=keycloak:keycloak plannu-login-theme.jar /opt/keycloak/providers/plannu-login-theme.jar
