import type { I18n } from "./i18n";

// Keycloak writes some messages on the server, from its own bundle (not from the translations in i18n.ts), so Keycloakify cannot override them.
// These are the stock texts shown when an e-mail link was already used or has expired; they are swapped for our own wording.
const STOCK_EXPIRED_ACTION = new Set([
  "Ação expirada. Por favor, continue com o login agora.",
  "Ação expirada. Por favor, comece novamente.",
  "Ação expirada.",
  "Action expired. Please continue with login now.",
  "Action expired. Please start again.",
  "Action expired.",
]);

export function localizeServerMessage(summary: string, i18n: I18n): string {
  return STOCK_EXPIRED_ACTION.has(summary.trim()) ? i18n.msgStr("expiredActionMessage") : summary;
}
