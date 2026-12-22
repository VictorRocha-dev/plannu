# Plannu Keycloak realm

`realm-plannu.json` is the versioned definition of the `plannu` realm (ADR: login with Keycloak, API as resource server, Next as BFF). It contains no secrets: values come from environment variables through Keycloak's `${VAR}` / `${VAR:default}` placeholders, resolved at import time. Validated against Keycloak 26.8.3 with the magic link extension (see `Dockerfile`).

## What it sets

- Realm `plannu`, default locale `pt-BR`, `en` available.
- Passwordless: the browser flow `plannu browser` is existing session, then Google (`kc_idp_hint=google`), then the e-mail link form (`ext-magic-form` from `io.phasetwo.keycloak:keycloak-magic-link`). The form creates the account on first use and redeeming the link marks the e-mail verified. Each link works once and lasts 24 hours (config `plannu magic link`; the extension's default would let a link be reused). There is no password form, no self registration page and no reset password.
- First and last name are optional in the user profile: a passwordless sign-up only knows the e-mail.
- Email is the username, remember me on. `verifyEmail` is off: the e-mail link already proves the address and Google's address is trusted, so a separate verification e-mail would only add a step (it used to block a Google login linked to an account first created by an unclicked e-mail link).
- Brute force protection: temporary lockout after 5 failures (wait grows by 60 s up to 15 min), no permanent lockout (avoids locking someone out on purpose).
- Password policy (kept for admin-created accounts only): min 10 characters, not equal to username/email, last 3 passwords remembered (per NIST 800-63B).
- Tokens: access token 5 min; SSO session idle 7 days, max 30 days (30/90 with "remember me"); refresh tokens rotate (`revokeRefreshToken`) so a stolen one is single use.
- Clients (Direct Access Grants OFF in all):
  - `plannu-web`: confidential, standard flow only, PKCE S256, redirect `http://localhost:5175/api/auth/callback/keycloak`, post-logout `http://localhost:5175/*`, web origin `http://localhost:5175`.
  - `plannu-mobile`: public, PKCE S256, redirect and post-logout `com.yelvo.plannu:/oauth2redirect`.
  - `plannu-mcp`: public, PKCE S256, consent required (the assistant gets an explicit consent screen), audience `plannu-mcp` instead of `plannu-api` (so its token opens only `/mcp` and never the REST API), no `roles` claim, for AI assistants (MCP server of the API, see `docs/mcp.md`): redirects `https://claude.ai/api/mcp/auth_callback`, `https://claude.com/api/mcp/auth_callback` and loopback `http://localhost/callback`, `http://127.0.0.1/callback` (Keycloak accepts any port on loopback). In Claude, paste its id in the connector's advanced settings (OAuth Client ID, no secret). Dynamic client registration and client id metadata documents are NOT enabled (Keycloak 26.8 still marks them experimental).
  - `plannu-web` and `plannu-mobile` have an audience mapper adding `aud: plannu-api` to the access token. `email` and `name` come from the default `email` and `profile` scopes (their mappers write to the access token).
- Identity provider `google` (alias used by `kc_idp_hint=google`), `trustEmail` on, first broker login flow `plannu first broker login`: create the user if the email is new, otherwise auto-link to the existing account with the same email (no password prompt). Risk: auto-link is safe only because a local account can log in only after proving the e-mail (the link); do not add a password login without e-mail verification.
- SMTP: no auth, no TLS, meant for Mailpit.
- Login and e-mail theme `plannu`, from `auth-theme/` (Keycloakify). The image copies its jar, so build it before `docker compose up --build`.

## Environment variables

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `PLANNU_WEB_CLIENT_SECRET` | yes | none | Secret of `plannu-web` (same value in the web app, `AUTH_KEYCLOAK_SECRET`) |
| `PLANNU_DEMO_ENABLED` | no | `false` | `true` creates the client `plannu-demo` (the live demo; the API needs `PLANNU_DEMO_ENABLED=true` too) |
| `PLANNU_DEMO_CLIENT_SECRET` | with the demo | `unset` | Secret of `plannu-demo` (same value in the demo app, `DEMO_CLIENT_SECRET`) |
| `PLANNU_ACCOUNT_ADMIN_ENABLED` | no | `false` | `true` creates the client `plannu-account-admin` (the API deletes a person's login when they delete the account; its service account may only manage users, through fine-grained permissions: run `account-admin-permissions.sh` once, see `docs/account-deletion.md`) |
| `PLANNU_ACCOUNT_ADMIN_CLIENT_SECRET` | with account deletion | `unset` | Secret of `plannu-account-admin` (same value in the API, `PLANNU_KEYCLOAK_ADMIN_CLIENT_SECRET`). On a realm that already exists the file is ignored: create the client by hand, see `docs/account-deletion.md` |
| `GOOGLE_IDP_ENABLED` | no | `false` | `true` turns the Google button on |
| `GOOGLE_CLIENT_ID` | no | `unset` | Google OAuth client id |
| `GOOGLE_CLIENT_SECRET` | no | `unset` | Google OAuth client secret |
| `SMTP_HOST` | no | `mailpit` | SMTP host |
| `SMTP_PORT` | no | `1025` | SMTP port |
| `SMTP_FROM` | no | `no-reply@plannu.local` | From address |

Google redirect URI to register in Google Cloud: `http://localhost:8180/realms/plannu/broker/google/endpoint`.

## Docker

`infra/docker-compose.yml` builds `Dockerfile` (Keycloak 26.8.3 plus the extension jar, downloaded from Maven Central and pinned by checksum, never committed: it is under the Elastic License 2.0), starts with `--import-realm`, passes the variables above and adds Mailpit (every e-mail at http://localhost:8025). `KC_SPI_AUTHENTICATOR__EXT_MAGIC_FORM__CREATE_DEFAULT_FLOW=false` stops the extension from adding its own flow, since the realm brings `plannu browser`.

## The live demo client

`plannu-demo` is a confidential client with a service account and no user, no roles and no browser flow. The demo (the web app built for `/demo`) asks for a token with `client_credentials` and shares it between all visits; nothing is sent to the browser. The access token lasts 30 minutes and carries the audience `plannu-api`. The API recognizes it by the `azp` claim and treats it as one fixed, read-only example account (it never reads a subject, an e-mail or a name from it). The client exists only with `PLANNU_DEMO_ENABLED=true`; set the same secret as `DEMO_CLIENT_SECRET` in the demo app and turn the demo on in the API too (`PLANNU_DEMO_ENABLED=true`). With the API switch off, a token of this client is refused with 401.

## Important behaviours

- Import uses strategy IGNORE_EXISTING: if realm `plannu` already exists in the `keycloak` database, the file is skipped. To apply changes, delete the realm in the admin console (or drop the keycloak DB / volume) and restart.
- An empty Google variable (`GOOGLE_CLIENT_ID=`) resolves to an empty string; use the defaults above (omit the vars) while Google is off.

## Re-export after changing the realm in the console

```bash
docker compose exec keycloak /opt/keycloak/bin/kc.sh export --realm plannu --users skip --file /tmp/realm-plannu.json
docker compose cp keycloak:/tmp/realm-plannu.json infra/keycloak/realm-plannu.json
```

The export masks secrets (`**********`) and replaces placeholders with literal values: restore the `${...}` placeholders and the `secret` of `plannu-web` by hand, and normalize to LF before committing. Run the export against a stopped server or a second container if the running one complains about the port.
