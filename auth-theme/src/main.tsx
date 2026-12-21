import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { KcPage } from "./kc.gen";
import { readThemeCookie } from "@/lib/theme-cookie";
import "./index.css";

// Same theme as the app (shared cookie, light by default), set before the first paint.
document.documentElement.classList.toggle("dark", readThemeCookie() === "dark");

// Previewing a page with `npm run dev` (Storybook is the usual way): uncomment, pick a pageId, then comment it back.
/*
import { getKcContextMock } from "./login/KcPageStory";

if (import.meta.env.DEV) {
  window.kcContext = getKcContextMock({ pageId: "login-username.ftl", overrides: {} });
}
*/

createRoot(document.getElementById("root")!).render(<StrictMode>{!window.kcContext ? <h1>No Keycloak Context</h1> : <KcPage kcContext={window.kcContext} />}</StrictMode>);
