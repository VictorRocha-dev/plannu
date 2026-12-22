import { cx } from "@/lib/cx";
import type { KcContext } from "../KcContext";
import type { I18n } from "../i18n";
import type Template from "../Template";

type Props = { kcContext: Extract<KcContext, { pageId: "login-oauth-grant.ftl" }>; i18n: I18n; Template: typeof Template; doUseDefaultCss: boolean; classes?: never };

// Same weight for both answers: identical buttons, same size and style, "Cancelar" first so Enter never lands on "Permitir" by accident.
const answerClasses =
  "inline-flex h-12 w-full items-center justify-center rounded-xl border border-line-strong bg-surface px-6 text-[15px] font-semibold text-ink transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

function Block({ title, children, tone }: { title: string; children: string; tone?: "quiet" }) {
  return (
    <section className={cx("rounded-2xl border border-line px-4 py-3.5", tone === "quiet" ? "bg-surface-muted" : "bg-surface")}>
      <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
      <p className="mt-1 text-[14px] leading-relaxed text-ink-muted">{children}</p>
    </section>
  );
}

/** Consent screen (login-oauth-grant): what the AI assistant asks to do, on which account, and how to undo it. */
export default function ConsentPage(props: Props) {
  const { kcContext, i18n, doUseDefaultCss, Template } = props;
  const { msg, msgStr, advancedMsgStr } = i18n;
  const { url, oauth, client } = kcContext;
  const user = (kcContext as { user?: { email?: string; username?: string } }).user;
  // Only what Keycloak itself says: a remembered address could name another account than the one signed in.
  const email = user?.email ?? user?.username ?? kcContext.auth?.attemptedUsername;
  const isAssistant = client.clientId === "plannu-mcp";
  const appName = isAssistant ? msgStr("plannuConsentAssistant") : client.name ? advancedMsgStr(client.name) : client.clientId;

  return (
    <Template
      kcContext={kcContext}
      i18n={i18n}
      doUseDefaultCss={doUseDefaultCss}
      displayMessage={false}
      headerNode={msg("plannuConsentTitle")}
      subtitle={msgStr("plannuConsentLead", appName)}
    >
      <div id="kc-oauth" className="flex flex-col gap-3">
        <p className="rounded-2xl bg-surface-muted px-4 py-3 text-[14px] text-ink-muted">
          <span className="block text-[12.5px]">{msg("plannuConsentAccount")}</span>
          <strong className="mt-0.5 block font-semibold break-words text-ink">{email ?? msgStr("plannuConsentAccountUnknown")}</strong>
        </p>
        <Block title={msgStr("plannuConsentSeeTitle")}>{msgStr("plannuConsentSee")}</Block>
        <Block title={msgStr("plannuConsentChangeTitle")}>{msgStr("plannuConsentChange")}</Block>
        <Block title={msgStr("plannuConsentNeverTitle")}>{msgStr("plannuConsentNever")}</Block>
        <p className="px-1 text-[13.5px] leading-relaxed text-ink-muted">{msg("plannuConsentUndo")}</p>
        <p role="note" className="rounded-2xl border border-signal bg-signal-soft px-4 py-3 text-[14px] leading-relaxed font-medium text-signal-text">
          {msg("plannuConsentWarning")}
        </p>
        {oauth.clientScopesRequested.length > 0 ? (
          <details className="px-1 text-[13px] text-ink-subtle">
            <summary className="w-fit rounded-md underline underline-offset-2">{msg("plannuConsentDetails")}</summary>
            <ul className="mt-2 list-disc pl-5">
              {oauth.clientScopesRequested.map(scope => (
                <li key={scope.consentScreenText}>
                  {advancedMsgStr(scope.consentScreenText)}
                  {scope.dynamicScopeParameter ? <>: <b>{scope.dynamicScopeParameter}</b></> : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        <form action={url.oauthAction} method="POST" className="mt-3">
          <input type="hidden" name="code" value={oauth.code} />
          <div id="kc-form-buttons" className="grid grid-cols-2 gap-3">
            <button type="submit" name="cancel" id="kc-cancel" value="No" className={answerClasses}>
              {msg("plannuConsentCancel")}
            </button>
            <button type="submit" name="accept" id="kc-login" value="Yes" className={answerClasses}>
              {msg("plannuConsentAllow")}
            </button>
          </div>
        </form>
      </div>
    </Template>
  );
}
