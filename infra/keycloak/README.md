# Plannu Keycloak realm

`realm-plannu.json` is the versioned definition of the `plannu` realm (ADR: login with Keycloak, API as resource server, Next as BFF). It contains no secrets: values come from environment variables through Keycloak's `${VAR}` / `${VAR:default}` placeholders, resolved at import time. Validated against Keycloak 26.5.2.

## What it sets

- Realm `plannu`, default locale `pt-BR`, `en` available.
- Self registration on, email is the username, email verification on, reset password on, remember me on.
- Brute force protection: temporary lockout after 5 failures (wait grows by 60 s up to 15 min), no permanent lockout (avoids locking someone out on purpose).
- Password policy: min 10 characters, not equal to username/email, last 3 passwords remembered (length over composition rules, per NIST 800-63B).
- Tokens: access token 5 min; SSO session idle 7 days, max 30 days (30/90 with "remember me"); refresh tokens rotate (`revokeRefreshToken`) so a stolen one is single use.
- Clients (Direct Access Grants OFF in all):
  - `plannu-web`: confidential, standard flow only, PKCE S256, redirect `http://localhost:5175/api/auth/callback/keycloak`, post-logout `http://localhost:5175/*`, web origin `http://localhost:5175`.
  - `plannu-mobile`: public, PKCE S256, redirect and post-logout `com.yelvo.plannu:/oauth2redirect`.
  - Both have an audience mapper adding `aud: plannu-api` to the access token. `email` and `name` come from the default `email` and `profile` scopes (their mappers write to the access token).
- Identity provider `google` (alias used by `kc_idp_hint=google`), `trustEmail` on, first broker login flow `plannu first broker login`: create the user if the email is new, otherwise auto-link to the existing account with the same email (no password prompt). Risk: auto-link is safe only because local accounts must verify email before logging in; do not turn off `verifyEmail`.
- SMTP: no auth, no TLS, meant for Mailpit.
- `loginTheme` is unset (Keycloak default). When the Keycloakify theme exists, deploy its jar to `/opt/keycloak/providers` and set Realm settings > Themes > Login theme = `plannu` (then re-export), or add `"loginTheme": "plannu"` to the JSON for a fresh realm.

## Environment variables

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `PLANNU_WEB_CLIENT_SECRET` | yes | none | Secret of `plannu-web` (same value in the web app, `AUTH_KEYCLOAK_SECRET`) |
| `GOOGLE_IDP_ENABLED` | no | `false` | `true` turns the Google button on |
| `GOOGLE_CLIENT_ID` | no | `unset` | Google OAuth client id |
| `GOOGLE_CLIENT_SECRET` | no | `unset` | Google OAuth client secret |
| `SMTP_HOST` | no | `mailpit` | SMTP host |
| `SMTP_PORT` | no | `1025` | SMTP port |
| `SMTP_FROM` | no | `no-reply@plannu.local` | From address |

Google redirect URI to register in Google Cloud: `http://localhost:8180/realms/plannu/broker/google/endpoint`.

## Compose changes needed (keycloak service)

```yaml
    command: ["start-dev", "--http-port=8180", "--import-realm"]
    environment:
      # existing vars, plus:
      PLANNU_WEB_CLIENT_SECRET: ${PLANNU_WEB_CLIENT_SECRET:?set it in infra/.env}
      GOOGLE_IDP_ENABLED: ${GOOGLE_IDP_ENABLED:-false}
      GOOGLE_CLIENT_ID: ${GOOGLE_CLIENT_ID:-unset}
      GOOGLE_CLIENT_SECRET: ${GOOGLE_CLIENT_SECRET:-unset}
      SMTP_HOST: mailpit
      SMTP_PORT: "1025"
    volumes:
      - ./keycloak/realm-plannu.json:/opt/keycloak/data/import/realm-plannu.json:ro
```

Add a `mailpit` service (`axllent/mailpit`, UI on 8025) on the same network. Add the new vars to `infra/.env.example`.

## Important behaviours

- Import uses strategy IGNORE_EXISTING: if realm `plannu` already exists in the `keycloak` database, the file is skipped. To apply changes, delete the realm in the admin console (or drop the keycloak DB / volume) and restart.
- An empty Google variable (`GOOGLE_CLIENT_ID=`) resolves to an empty string; use the defaults above (omit the vars) while Google is off.

## Re-export after changing the realm in the console

```bash
docker compose exec keycloak /opt/keycloak/bin/kc.sh export --realm plannu --users skip --file /tmp/realm-plannu.json
docker compose cp keycloak:/tmp/realm-plannu.json infra/keycloak/realm-plannu.json
```

The export masks secrets (`**********`) and replaces placeholders with literal values: restore the `${...}` placeholders and the `secret` of `plannu-web` by hand, and normalize to LF before committing. Run the export against a stopped server or a second container if the running one complains about the port.
