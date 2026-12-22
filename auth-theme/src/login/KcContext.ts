import type { ExtendKcContext } from "keycloakify/login";
import type { KcEnvName, ThemeName } from "../kc.gen";

export type KcContextExtension = {
  themeName: ThemeName;
  properties: Record<KcEnvName, string> & {};
};

// Pages that come from the Phase Two magic link extension (io.phasetwo.keycloak:keycloak-magic-link), not from Keycloak itself.
// Listing the id here is what makes Keycloakify generate view-email.ftl in the theme, so the extension's page gets our look.
export type KcContextExtensionPerPage = {
  "view-email.ftl": {};
  // Keycloak's consent data may carry the signed-in person (the page shows the e-mail so they know which account they are allowing).
  "login-oauth-grant.ftl": { user?: { email?: string; username?: string } };
};

export type KcContext = ExtendKcContext<KcContextExtension, KcContextExtensionPerPage>;
