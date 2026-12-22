"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { buttonClasses } from "@/components/ui/Button";
import { cx } from "@/lib/cx";
import { AppScreen } from "./AppScreen";
import { CodeButton } from "./CodeButton";
import { DEMO } from "./content";
import { SCREENS } from "./screens";
import "./demo.css";

/** If the demo has not opened by then, the button is given back: whatever slowed it down, the visitor can try again. */
const PENDING_LIMIT = 15_000;

const DESKTOP = "(min-width: 1150px) 1080px, 94vw";

/**
 * The real overview screen, dimmed and out of focus, behind the button that opens the demo. The whole window is the link, in the
 * same tab: /demo signs the visit in and goes on to the app, so it is the next page of the visit and not a side reference, the
 * back button returns here, and nothing can be blocked as a pop-up. Without an address the window stays and says "em breve".
 */
export function DemoWindow({ demo }: { demo: string | null }) {
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setPending(false), PENDING_LIMIT);
    return () => clearTimeout(timer);
  }, [pending]);
  // Coming back with the back button restores the page as it was left, pending included.
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => event.persisted && setPending(false);
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    const plain = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (pending) event.preventDefault();
    else if (plain) setPending(true);
  };

  const shot = (
    <>
      <div className="lp-demo-sharp" aria-hidden="true">
        <div className="max-sm:hidden">
          <AppScreen image={SCREENS.overview.desktop} alt="" sizes={DESKTOP} />
        </div>
        <div className="sm:hidden">
          <AppScreen image={SCREENS.overview.phone} alt="" sizes="330px" />
        </div>
      </div>
      <div className="lp-demo-blur" aria-hidden="true">
        <div className="max-sm:hidden">
          <AppScreen image={SCREENS.overview.desktop} alt="" sizes={DESKTOP} />
        </div>
        <div className="sm:hidden">
          <AppScreen image={SCREENS.overview.phone} alt="" sizes="330px" />
        </div>
      </div>
      <div className="lp-demo-center">
        {demo ? (
          <>
            <span className={buttonClasses("primary", "lg", "lp-demo-cta gap-2.5 px-7")}>
              {pending ? <Spinner /> : <PlayMark />}
              {pending ? DEMO.opening : DEMO.cta}
            </span>
            <span className="lp-demo-note">{DEMO.pill}</span>
          </>
        ) : (
          <>
            <CodeButton url={null} what="demo" place="demo" size="lg" className="lp-demo-cta bg-surface" />
            <span className="lp-demo-note">{DEMO.soonPill}</span>
          </>
        )}
      </div>
    </>
  );

  const chrome = (
    <div className="flex h-11 items-center gap-4 border-b border-line bg-surface-muted px-4 max-sm:hidden" aria-hidden="true">
      <span className="flex gap-1.5">
        <i className="size-2.5 rounded-full bg-line-strong" />
        <i className="size-2.5 rounded-full bg-line-strong" />
        <i className="size-2.5 rounded-full bg-line-strong" />
      </span>
      <span className="h-7 flex-1 rounded-md bg-surface px-3 text-left text-[13px] leading-7 text-ink-subtle shadow-[inset_0_0_0_1px_var(--yv-border)]">{DEMO.address}</span>
    </div>
  );

  const frame = "lp-window lp-demo rounded-b-none max-sm:mx-auto max-sm:max-w-[330px] max-sm:rounded-t-[30px]";
  if (!demo) {
    return (
      <div className={cx(frame, "lp-demo-off")}>
        {chrome}
        <div className="lp-demo-shot">{shot}</div>
      </div>
    );
  }
  return (
    <a href={demo} onClick={open} aria-busy={pending} aria-describedby="demo-about" className={cx(frame, "block")} data-cta="demo" data-pending={pending ? "" : undefined}>
      {chrome}
      <div className="lp-demo-shot">{shot}</div>
      <span role="status" className="sr-only">
        {pending ? DEMO.opening : ""}
      </span>
    </a>
  );
}

function PlayMark() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
      <path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2Z" />
    </svg>
  );
}

function Spinner() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true" className="animate-spin motion-reduce:animate-none">
      <path d="M12 3a9 9 0 1 0 9 9" />
    </svg>
  );
}
