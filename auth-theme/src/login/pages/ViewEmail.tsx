import { useState } from "react";
import { Button, buttonClasses } from "@/components/ui/Button";
import type { KcContext } from "../KcContext";
import type { I18n } from "../i18n";
import type Template from "../Template";

type Props = { kcContext: Extract<KcContext, { pageId: "view-email.ftl" }>; i18n: I18n; Template: typeof Template; doUseDefaultCss: boolean; classes?: never };

/** "Confira seu e-mail": the page the magic link extension shows after sending the link (its own "view-email.ftl"). */
export default function ViewEmail(props: Props) {
  const { kcContext, i18n, doUseDefaultCss, Template } = props;
  const { msg, msgStr } = i18n;
  const { url, auth } = kcContext;
  const [resending, setResending] = useState(false);

  return (
    <Template
      kcContext={kcContext}
      i18n={i18n}
      doUseDefaultCss={doUseDefaultCss}
      displayMessage={false}
      headerNode={null}
      documentTitle={`${msgStr("plannuCheckEmailTitle")} · Plannu`}
    >
      <div role="status" className="flex flex-col items-center text-center">
        <h1 className="text-[26px] leading-tight font-semibold tracking-tight text-ink">{msg("plannuCheckEmailTitle")}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
          {msgStr("plannuCheckEmailBody", "%EMAIL%")
            .split("%EMAIL%")
            .flatMap((part, index, parts) => [
              part,
              index < parts.length - 1 ? (
                <strong key={index} className="font-semibold break-words text-ink">
                  {auth?.attemptedUsername}
                </strong>
              ) : null,
            ])}
        </p>
        <p className="mt-3 text-[13px] leading-relaxed text-ink-subtle">{msg("plannuCheckEmailHint")}</p>
        <form action={url.loginAction} method="post" onSubmit={() => setResending(true)} className="mt-7 w-full">
          <Button type="submit" variant="secondary" size="lg" loading={resending} className="w-full">
            {msg("plannuResend")}
          </Button>
        </form>
        <a href={url.loginRestartFlowUrl} className={buttonClasses("ghost", "sm", "mt-3")}>
          {msg("plannuUseOtherEmail")}
        </a>
      </div>
    </Template>
  );
}
