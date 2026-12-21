import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { keycloakify } from "keycloakify/vite-plugin";

const root = path.dirname(fileURLToPath(import.meta.url));

// The theme reuses plain React files from ../web (Button, TextField, icons, brand, design tokens) through the `@` alias.
// `react` is pinned to this project's copy so web/node_modules does not bring a second React into the bundle.
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    keycloakify({
      themeName: "plannu",
      accountThemeImplementation: "none",
      // Only the jar for Keycloak 26 (the "all-other-versions" range); the 22-to-25 jar is not built.
      keycloakVersionTargets: {
        "22-to-25": false,
        "all-other-versions": "plannu-login-theme.jar",
      },
      // Where the "Termos de uso" and "Política de privacidade" links point to (the web app).
      // PLANNU_THEME_COOKIE_DOMAIN: parent domain of the shared theme cookie (e.g. ".plannu.com.br"); empty in development.
      environmentVariables: [
        { name: "PLANNU_WEB_URL", default: "http://localhost:5175" },
        { name: "PLANNU_THEME_COOKIE_DOMAIN", default: "" },
      ],
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(root, "../web/src"),
      "~": path.resolve(root, "src"),
      react: path.resolve(root, "node_modules/react"),
      "react-dom": path.resolve(root, "node_modules/react-dom"),
    },
    dedupe: ["react", "react-dom"],
  },
  server: { fs: { allow: [path.resolve(root, "..")] } },
});
