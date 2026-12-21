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
};

export type KcContext = ExtendKcContext<KcContextExtension, KcContextExtensionPerPage>;
