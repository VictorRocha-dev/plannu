import { useState } from "react";
import { Button, buttonClasses } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import type { KcContext } from "../KcContext";
import type { I18n } from "../i18n";
import { localizeServerMessage } from "../serverMessages";
import type Template from "../Template";
import { GoogleIcon } from "./GoogleIcon";
import { TermsNotice } from "./TermsNotice";

type Props = { kcContext: Extract<KcContext, { pageId: "login-username.ftl" }>; i18n: I18n; Template: typeof Template; doUseDefaultCss: boolean; classes?: never };

/**
 * Passwordless sign-in: "Entrar com Google" (Keycloak's identity provider link) and an e-mail field that sends the magic link.
 * The magic link extension renders this page ("login-username.ftl") and posts the e-mail back to `url.loginAction`.
 */
export default function LoginUsername(props: Props) {
  const { kcContext, i18n, doUseDefaultCss, Template } = props;
  const { msg, msgStr } = i18n;
  const { url, social, login, usernameHidden, messagesPerField, properties } = kcContext;
  const [submitting, setSubmitting] = useState(false);

  const google = social?.providers?.find(provider => provider.alias === "google");
  const fieldError = messagesPerField.existsError("username") ? localizeServerMessage(messagesPerField.getFirstError("username"), i18n) : null;

  return (
    <Template
      kcContext={kcContext}
      i18n={i18n}
      doUseDefaultCss={doUseDefaultCss}
      displayMessage={!fieldError}
      headerNode={msg("plannuLoginTitle")}
      subtitle={msg("plannuLoginSubtitle")}
    >
      {google ? (
        <a href={google.loginUrl} id={`social-${google.alias}`} className={buttonClasses("secondary", "lg", "w-full")}>
          <GoogleIcon />
          {msg("plannuGoogle")}
        </a>
      ) : null}
      {google ? (
        <div className="my-6 flex items-center gap-3 text-[13px] text-ink-subtle" aria-hidden="true">
          <span className="h-px flex-1 bg-line" />
          {msg("plannuOr")}
          <span className="h-px flex-1 bg-line" />
        </div>
      ) : null}
      <form id="kc-form-login" action={url.loginAction} method="post" onSubmit={() => setSubmitting(true)} className="flex flex-col gap-3" noValidate>
        <TextField
          label={msg("plannuEmail")}
          name="username"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder={msgStr("plannuEmailPlaceholder")}
          defaultValue={login.username ?? ""}
          error={fieldError}
          autoFocus
          required
          maxLength={254}
          hidden={usernameHidden}
        />
        <Button type="submit" size="lg" variant="primary" loading={submitting} className="w-full">
          {msg("plannuSendLink")}
        </Button>
      </form>
      <TermsNotice i18n={i18n} webUrl={properties.PLANNU_WEB_URL} />
    </Template>
  );
}
