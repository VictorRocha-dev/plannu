import { readStorage, writeStorage } from "./storage";

// Light is the default theme; the choice lives in localStorage and the `.dark` class on <html>.
export type Theme = "light" | "dark";

const DEFAULT_THEME: Theme = "light";
const THEME_KEY = "yf-theme";
const THEME_EVENT = "yf-theme-change";

/** Inline script for <head>: applies the saved theme before the first paint (the server renders the light one). */
export const themeInitScript = `try{document.documentElement.classList.toggle("dark",localStorage.getItem("${THEME_KEY}")==="dark")}catch(e){}`;

export const subscribeTheme = (onChange: () => void) => {
  window.addEventListener(THEME_EVENT, onChange);
  return () => window.removeEventListener(THEME_EVENT, onChange);
};

export const readTheme = (): Theme => (readStorage(THEME_KEY) === "dark" ? "dark" : DEFAULT_THEME);

/** Server snapshot for useSyncExternalStore: what the HTML is rendered with. */
export const serverTheme = (): Theme => DEFAULT_THEME;

export function setTheme(next: Theme) {
  document.documentElement.classList.toggle("dark", next === "dark");
  writeStorage(THEME_KEY, next);
  window.dispatchEvent(new Event(THEME_EVENT));
}
