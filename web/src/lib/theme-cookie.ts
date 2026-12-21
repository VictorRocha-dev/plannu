// The theme choice shared by the app and the Keycloak login page: one cookie both read and write.
// Pure helpers, no imports: auth-theme reuses this file through its `@` alias.

export type ThemeChoice = "light" | "dark";

export const THEME_COOKIE = "plannu_theme";
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** The theme stored in a `document.cookie` string, or null when there is none (or it is not a known value). */
export function parseThemeCookie(cookieString: string): ThemeChoice | null {
  for (const part of cookieString.split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === THEME_COOKIE) return value === "dark" || value === "light" ? value : null;
  }
  return null;
}

/** The `Set-Cookie` style string: path=/, SameSite=Lax, one year, Secure on https, Domain only when configured (dev uses none). */
export function serializeThemeCookie(theme: ThemeChoice, options: { domain?: string; secure?: boolean } = {}): string {
  const parts = [`${THEME_COOKIE}=${theme}`, "path=/", `max-age=${ONE_YEAR_SECONDS}`, "SameSite=Lax"];
  const domain = options.domain?.trim();
  if (domain) parts.push(`Domain=${domain}`);
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

export function readThemeCookie(): ThemeChoice | null {
  try {
    return parseThemeCookie(document.cookie);
  } catch {
    return null;
  }
}

export function writeThemeCookie(theme: ThemeChoice, domain?: string): void {
  try {
    document.cookie = serializeThemeCookie(theme, { domain, secure: window.location.protocol === "https:" });
  } catch {
    // Cookies disabled: the choice is simply not shared.
  }
}
