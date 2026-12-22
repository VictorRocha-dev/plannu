import { useEffect, useState, type ReactNode } from "react";
import type { TemplateProps } from "keycloakify/login/TemplateProps";
import { useInitialize } from "keycloakify/login/Template.useInitialize";
import { kcSanitize } from "keycloakify/lib/kcSanitize";
import { MoonIcon, SunIcon } from "@/components/icons";
import { brand } from "@/config/brand";
import { writeThemeCookie } from "@/lib/theme-cookie";
import { cx } from "@/lib/cx";
import { Scene } from "./scene/Scene";
import { PeekYel } from "./scene/PeekYel";
import { ResultYel, type ResultTone } from "./scene/ResultYel";
import { Wordmark } from "./Wordmark";
import { localizeServerMessage } from "./serverMessages";
import type { KcContext } from "./KcContext";
import type { I18n } from "./i18n";

// One centered card over the animated scene, as the one Template of every page. Yel peeks over the card on forms and plays on result pages.

type PlannuTemplateProps = TemplateProps<KcContext, I18n> & { subtitle?: ReactNode };

export default function Template(props: PlannuTemplateProps) {
  const { kcContext, i18n, doUseDefaultCss, headerNode, subtitle, displayMessage = true, socialProvidersNode = null, displayInfo = false, infoNode = null, documentTitle, children } = props;
  const { msgStr } = i18n;
  const { auth, url, message, isAppInitiatedAction, properties } = kcContext;

  useEffect(() => {
    document.title = documentTitle ?? `${msgStr("plannuLoginTitle")} · ${brand.name}`;
  }, []);

  // Same theme as the app: the shared cookie decides (set before first paint in main.tsx), light by default.
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const toggleTheme = () => {
    const next = dark ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    writeThemeCookie(next, properties.PLANNU_THEME_COOKIE_DOMAIN);
    setDark(next === "dark");
  };

  const { isReadyToRender } = useInitialize({ kcContext, doUseDefaultCss });
  if (!isReadyToRender) return null;

  const showAttempted = auth !== undefined && auth.showUsername && !auth.showResetCredentials;
  const visibleMessage = displayMessage && message !== undefined && (message.type !== "warning" || !isAppInitiatedAction) ? message : null;

  const tone = resultTone(kcContext.pageId, message?.type);

  return (
    <div className="relative isolate min-h-dvh text-ink">
      <Scene />
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={dark ? "Usar tema claro" : "Usar tema escuro"}
        title={dark ? "Usar tema claro" : "Usar tema escuro"}
        className="fixed top-4 right-4 z-20 grid size-11 place-items-center rounded-xl border border-line bg-surface text-ink-muted outline-none transition-colors hover:bg-surface-muted hover:text-ink focus-visible:ring-4 focus-visible:ring-focus/25"
      >
        {dark ? <SunIcon aria-hidden="true" className="size-[22px]" /> : <MoonIcon aria-hidden="true" className="size-[22px]" />}
      </button>
      <main className="relative z-10 flex min-h-dvh items-center justify-center px-4 py-20 sm:py-24">
        <div className={cx("relative w-full max-w-[480px]", tone ? undefined : "mt-[88px]")}>
          {tone ? null : <PeekYel />}
          <div className="scn-card relative z-[1] rounded-3xl border border-line bg-surface p-7 shadow-popover sm:p-10">
            <div className="flex justify-center">
              <a
                href={properties.PLANNU_WEB_URL}
                aria-label={`${brand.name}, voltar para a página inicial`}
                className="cursor-pointer rounded-xl px-2 py-1 outline-none transition-opacity hover:opacity-80 focus-visible:ring-4 focus-visible:ring-focus/30"
              >
                <Wordmark height={44} />
              </a>
            </div>
            {tone ? <div className="mt-5"><ResultYel tone={tone} /></div> : null}
            {showAttempted ? (
              <p className="mt-6 flex items-center justify-between gap-3 text-[14px] text-ink-muted">
                <span id="kc-attempted-username" className="break-all">
                  {auth.attemptedUsername}
                </span>
                <a id="reset-login" href={url.loginRestartFlowUrl} className="shrink-0 font-medium underline underline-offset-2 hover:text-ink">
                  {msgStr("restartLoginTooltip")}
                </a>
              </p>
            ) : null}
            {headerNode ? (
              <h1 id="kc-page-title" className="mt-7 text-center text-[26px] leading-tight font-semibold tracking-tight text-ink">
                {headerNode}
              </h1>
            ) : null}
            {subtitle ? <p className="mt-2 text-center text-[15px] leading-relaxed text-balance text-ink-muted">{subtitle}</p> : null}
            {visibleMessage ? (
              <p
                role={visibleMessage.type === "error" ? "alert" : "status"}
                className={
                  visibleMessage.type === "error"
                    ? "mt-5 rounded-xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger"
                    : "mt-5 rounded-xl bg-surface-muted px-4 py-3 text-[14px] font-medium text-ink"
                }
                dangerouslySetInnerHTML={{ __html: kcSanitize(localizeServerMessage(visibleMessage.summary, i18n)) }}
              />
            ) : null}
            <div className={tone && !headerNode ? "mt-4" : "mt-6"}>{children}</div>
            {socialProvidersNode}
            {displayInfo ? <div id="kc-info" className="mt-6 text-center text-[14px] text-ink-muted">{infoNode}</div> : null}
          </div>
        </div>
      </main>
    </div>
  );
}

/** Pages that report an outcome get the lively Yel; the forms get the one that peeks over the card. */
function resultTone(pageId: KcContext["pageId"], messageType: string | undefined): ResultTone | null {
  switch (pageId) {
    case "view-email.ftl":
    case "login-verify-email.ftl":
    case "login-idp-link-email.ftl":
      return "waiting";
    case "error.ftl":
    case "login-page-expired.ftl":
      return "problem";
    case "info.ftl":
      return messageType === "error" || messageType === "warning" ? "problem" : "success";
    default:
      return null;
  }
}
