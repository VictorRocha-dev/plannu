import { Suspense, lazy } from "react";
import DefaultPage from "keycloakify/login/DefaultPage";
import type { KcContext } from "./KcContext";
import { useI18n } from "./i18n";
import Template from "./Template";
import { classes } from "./classes";
import LoginUsername from "./pages/LoginUsername";
import ErrorPage from "./pages/ErrorPage";
import ViewEmail from "./pages/ViewEmail";
import ConsentPage from "./pages/ConsentPage";

const UserProfileFormFields = lazy(() => import("keycloakify/login/UserProfileFormFields"));

// Redrawn by us: login-username (Google + e-mail link) and view-email (check your e-mail), both rendered by the magic link extension, error, and
// login-oauth-grant (the consent screen when an AI assistant asks to connect).
// register, info and logout-confirm are Keycloakify's pages inside our Template, styled by `classes`.
// Every other page (OTP, update profile, page expired, ...) falls back the same way. Keycloak's PatternFly CSS is off (doUseDefaultCss=false).
export default function KcPage(props: { kcContext: KcContext }) {
  const { kcContext } = props;
  const { i18n } = useI18n({ kcContext });

  return (
    <Suspense>
      {(() => {
        switch (kcContext.pageId) {
          case "login-username.ftl":
            return <LoginUsername kcContext={kcContext} i18n={i18n} Template={Template} doUseDefaultCss={false} />;
          case "view-email.ftl":
            return <ViewEmail kcContext={kcContext} i18n={i18n} Template={Template} doUseDefaultCss={false} />;
          case "login-oauth-grant.ftl":
            return <ConsentPage kcContext={kcContext} i18n={i18n} Template={Template} doUseDefaultCss={false} />;
          case "error.ftl":
            return <ErrorPage kcContext={kcContext} i18n={i18n} Template={Template} doUseDefaultCss={false} />;
          default:
            return (
              <DefaultPage
                kcContext={kcContext}
                i18n={i18n}
                classes={classes}
                Template={Template}
                doUseDefaultCss={false}
                UserProfileFormFields={UserProfileFormFields}
                doMakeUserConfirmPassword={true}
              />
            );
        }
      })()}
    </Suspense>
  );
}
