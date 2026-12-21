import { useEffect, useState, type ReactNode } from "react";
import type { TemplateProps } from "keycloakify/login/TemplateProps";
import { useInitialize } from "keycloakify/login/Template.useInitialize";
import { kcSanitize } from "keycloakify/lib/kcSanitize";
import { MoonIcon, SunIcon } from "@/components/icons";
import { brand } from "@/config/brand";
import { writeThemeCookie } from "@/lib/theme-cookie";
import { Logo, Mascot } from "./Brand";
import { localizeServerMessage } from "./serverMessages";
import type { KcContext } from "./KcContext";
import type { I18n } from "./i18n";

// Full-screen frame of web/src/app/login/AuthFrame.tsx (brand panel on wide screens, centered card), as the one Template of every page.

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

  return (
    <div className="flex min-h-dvh gap-4 bg-page text-ink lg:p-4">
      <aside className="relative hidden w-[44%] max-w-[620px] shrink-0 flex-col justify-between overflow-hidden rounded-3xl bg-nav p-12 text-nav-text lg:flex">
        <Logo height={64} className="self-start" />
        <div className="relative z-10 max-w-md">
          <p className="text-[14px] font-medium text-nav-muted">Finanças pessoais</p>
          <h1 className="mt-3 text-[40px] leading-[1.12] font-semibold tracking-tight">Cada real da sua vida, no lugar certo.</h1>
          <p className="mt-5 text-[16px] leading-relaxed text-nav-muted">{brand.description}</p>
        </div>
        <Mascot height={190} className="absolute right-10 bottom-10" />
        <p className="relative z-10 text-xs text-nav-muted">{brand.maker}</p>
      </aside>
      <main className="relative flex flex-1 items-center justify-center px-5 py-10">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={dark ? "Usar tema claro" : "Usar tema escuro"}
          title={dark ? "Usar tema claro" : "Usar tema escuro"}
          className="absolute top-4 right-4 grid size-10 place-items-center rounded-lg text-ink-muted outline-none transition-colors hover:bg-surface-muted hover:text-ink focus-visible:ring-4 focus-visible:ring-focus/25 lg:top-2 lg:right-2"
        >
          {dark ? <SunIcon aria-hidden="true" className="size-[22px]" /> : <MoonIcon aria-hidden="true" className="size-[22px]" />}
        </button>
        <div className="w-full max-w-[400px]">
          <div className="mb-8 flex items-center gap-2.5 rounded-lg bg-nav px-4 py-3 text-nav-text lg:hidden">
            <Logo height={50} />
          </div>
          <div className="rounded-3xl border border-line bg-surface p-7 sm:p-8">
            {showAttempted ? (
              <p className="mb-3 flex items-center justify-between gap-3 text-[14px] text-ink-muted">
                <span id="kc-attempted-username" className="break-all">
                  {auth.attemptedUsername}
                </span>
                <a id="reset-login" href={url.loginRestartFlowUrl} className="shrink-0 font-medium underline underline-offset-2 hover:text-ink">
                  {msgStr("restartLoginTooltip")}
                </a>
              </p>
            ) : null}
            {headerNode ? (
              <h2 id="kc-page-title" className="text-[24px] font-semibold tracking-tight text-ink">
                {headerNode}
              </h2>
            ) : null}
            {subtitle ? <p className="mt-1.5 text-[14.5px] text-ink-muted">{subtitle}</p> : null}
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
            <div className={headerNode ? "mt-6" : undefined}>{children}</div>
            {socialProvidersNode}
            {displayInfo ? <div id="kc-info" className="mt-6 text-center text-[14px] text-ink-muted">{infoNode}</div> : null}
          </div>
        </div>
      </main>
    </div>
  );
}

