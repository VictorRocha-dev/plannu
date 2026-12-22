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

// The stock answer of the e-mail field when it is empty or not an address: "username" is jargon here, and it does not say what to do.
const STOCK_INVALID_EMAIL = new Set([
  "Nome de usuário e endereço de e-mail inválido.",
  "Nome de usuário ou endereço de e-mail inválido.",
  "Invalid username or email.",
  "Invalid username or email address.",
]);

export function localizeServerMessage(summary: string, i18n: I18n): string {
  const text = summary.trim();
  if (STOCK_INVALID_EMAIL.has(text)) return i18n.msgStr("plannuInvalidEmail");
  return STOCK_EXPIRED_ACTION.has(text) ? i18n.msgStr("expiredActionMessage") : summary;
}
