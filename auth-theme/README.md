# Plannu auth theme

The Plannu login theme for Keycloak, written in React with [Keycloakify](https://docs.keycloakify.dev) 11.16.7 (Vite, Tailwind 4, TypeScript).
Keycloak keeps doing the authentication; this project only draws its pages so they look like the web app's own login screens.

- Theme name: `plannu` (login theme and email theme). Built for Keycloak 26 (jar `plannu-login-theme.jar`).
- Sign-in is passwordless: "Entrar com Google" (Keycloak identity provider `google`) plus an e-mail field that sends a magic link. The link comes from the Phase Two extension [`io.phasetwo.keycloak:keycloak-magic-link`](https://github.com/p2-inc/keycloak-magic-link) (0.104, built for Keycloak 26.8.3), used by the realm flow `plannu browser`.
- Pages drawn here: `login-username.ftl` (Google + e-mail), `view-email.ftl` ("Confira seu e-mail", a page of the extension). Pages from Keycloakify inside the same frame and styled with the web app's classes: `register`, `info`, `error`, `logout-confirm`, and every other page as a fallback (Keycloak's PatternFly CSS is off).
- Email theme (`src/email`): branded layout and pt-BR / en texts of the magic link e-mail.
- The design comes from `../web`, by import through the `@` alias (see `vite.config.ts`): `globals.css` tokens, `Button`, `TextField`, `Spinner`, field styles, icons, `brand` config and the brand SVGs. Do not edit those from here.

## Preview

```bash
npm install
npm run storybook   # http://localhost:6006, one story per page (src/login/KcPage.stories.tsx)
```

`npm run typecheck` runs `tsc`. `npm run dev` only shows "No Keycloak Context" unless you enable the mock in `src/main.tsx`.

## Build the jar

```bash
npm run build-keycloak-theme   # output: dist_keycloak/plannu-login-theme.jar
```

Keycloakify calls `mvn`. The script `scripts/build-theme.mjs` uses a `mvn` on PATH if there is one; otherwise it writes a temporary `mvn` shim (`.mvn-shim/`, git-ignored) that forwards to the Maven wrapper of this repo (`api/mvnw`), so no global Maven install is needed. The wrapper needs `JAVA_HOME` (17 or newer); if it is not set the script picks the newest JDK in `~/.jdks`. Maven is downloaded once by the wrapper into `~/.m2/wrapper`.

On Windows the jar cannot be replaced while a container has it mounted: remove the container before rebuilding.

## Install

1. Put `dist_keycloak/plannu-login-theme.jar` in `/opt/keycloak/providers/`, together with the magic link extension jar (download `keycloak-magic-link-0.104.jar` from Maven Central; it is not kept in this repository). Production images run `kc.sh build` after that; `start-dev` needs only a restart.
2. Realm `plannu` needs `"loginTheme": "plannu"` and `"emailTheme": "plannu"` (Realm settings > Themes), and `browserFlow` = `plannu browser`.
3. Optional environment variable `PLANNU_WEB_URL` (default `http://localhost:5175`): where the "Termos de uso" and "Política de privacidade" links point to.

## Local test used while building

A throwaway Keycloak 26.8.3 with both jars mounted, the realm file imported with `loginTheme`/`emailTheme` added, and Mailpit for the e-mail; screenshots taken with Playwright against the authorization URL of `plannu-web`.
