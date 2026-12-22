import { kcSanitize } from "keycloakify/lib/kcSanitize";
import { buttonClasses } from "@/components/ui/Button";
import { localizeServerMessage } from "../serverMessages";
import type { KcContext } from "../KcContext";
import type { I18n } from "../i18n";
import type Template from "../Template";

type Props = { kcContext: Extract<KcContext, { pageId: "error.ftl" }>; i18n: I18n; Template: typeof Template; doUseDefaultCss: boolean; classes?: never };

/** Keycloak's error page with a primary "Voltar para o login" button (the app's login, which starts a new flow) in place of the text link. */
export default function ErrorPage(props: Props) {
  const { kcContext, i18n, doUseDefaultCss, Template } = props;
  const { message, client, skipLink, properties } = kcContext;
  const { msg } = i18n;
  const loginUrl = client?.baseUrl ? client.baseUrl : `${properties.PLANNU_WEB_URL.replace(/\/$/, "")}/login`;

  return (
    <Template kcContext={kcContext} i18n={i18n} doUseDefaultCss={doUseDefaultCss} displayMessage={false} headerNode={msg("errorTitle")}>
      <div id="kc-error-message">
        <p className="text-center text-[15px] leading-relaxed text-ink-muted" dangerouslySetInnerHTML={{ __html: kcSanitize(localizeServerMessage(message.summary, i18n)) }} />
        {skipLink ? null : (
          <a id="backToApplication" href={loginUrl} className={buttonClasses("primary", "lg", "mt-7 w-full")}>
            {msg("plannuBackToLogin")}
          </a>
        )}
      </div>
    </Template>
  );
}
