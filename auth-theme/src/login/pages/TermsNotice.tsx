import type { I18n } from "../i18n";

/** "Ao continuar, você concorda com os Termos de uso e com a Política de privacidade." (links go to the web app). */
export function TermsNotice({ i18n, webUrl }: { i18n: I18n; webUrl: string }) {
  const { msgStr } = i18n;
  const base = webUrl.replace(/\/$/, "");
  const linkClasses = "font-medium text-ink-muted underline underline-offset-2 hover:text-ink";
  return (
    <p className="mt-7 text-center text-[12.5px] leading-relaxed text-ink-subtle">
      {msgStr("plannuTermsPrefix")}{" "}
      <a href={`${base}/termos`} target="_blank" rel="noreferrer" className={linkClasses}>
        {msgStr("plannuTerms")}
      </a>{" "}
      {msgStr("plannuTermsAnd")}{" "}
      <a href={`${base}/privacidade`} target="_blank" rel="noreferrer" className={linkClasses}>
        {msgStr("plannuPrivacy")}
      </a>
      .
    </p>
  );
}
