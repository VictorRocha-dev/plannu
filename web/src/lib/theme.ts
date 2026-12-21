import { readStorage, writeStorage } from "./storage";
import { THEME_COOKIE, readThemeCookie, writeThemeCookie } from "./theme-cookie";

// Light is the default theme. The choice lives in the `plannu_theme` cookie (shared with the Keycloak login page),
// mirrored in localStorage for older sessions, and shows as the `.dark` class on <html>.
export type Theme = "light" | "dark";

const DEFAULT_THEME: Theme = "light";
const THEME_KEY = "yf-theme";
const THEME_EVENT = "yf-theme-change";
// Parent domain shared with the login page in production (e.g. ".plannu.com.br"); empty in development.
const COOKIE_DOMAIN = process.env.NEXT_PUBLIC_THEME_COOKIE_DOMAIN ?? "";

/** Inline script for <head>: applies the saved theme (cookie, then localStorage, then light) before the first paint. */
export const themeInitScript = `try{var m=document.cookie.match(/(?:^|;\\s*)${THEME_COOKIE}=(light|dark)/),t=m?m[1]:localStorage.getItem("${THEME_KEY}");document.documentElement.classList.toggle("dark",t==="dark")}catch(e){}`;

export const subscribeTheme = (onChange: () => void) => {
  window.addEventListener(THEME_EVENT, onChange);
  return () => window.removeEventListener(THEME_EVENT, onChange);
};

export const readTheme = (): Theme => ((readThemeCookie() ?? readStorage(THEME_KEY)) === "dark" ? "dark" : DEFAULT_THEME);

/** Server snapshot for useSyncExternalStore: what the HTML is rendered with. */
export const serverTheme = (): Theme => DEFAULT_THEME;

export function setTheme(next: Theme) {
  document.documentElement.classList.toggle("dark", next === "dark");
  writeThemeCookie(next, COOKIE_DOMAIN);
  writeStorage(THEME_KEY, next);
  window.dispatchEvent(new Event(THEME_EVENT));
}
