import type { ReactNode } from "react";
import { YelScene } from "@/components/brand/YelScene";
import { pageClasses, panelClasses } from "@/components/layout/Page";

/** A whole-page notice with Yel above a title, a short text and the actions (the first one is the one to take). Error, not found and "server down" use it. */
export function YelNotice({ title, text, children, footnote }: { title: string; text: string; children: ReactNode; footnote?: string }) {
  return (
    <div className={pageClasses}>
      <section className={`${panelClasses} mx-auto flex max-w-xl flex-col items-center text-center`}>
        <YelScene variant="error" size={150} />
        <h1 className="mt-3 text-[20px] font-semibold tracking-tight text-ink">{title}</h1>
        <p className="mt-2 text-[14.5px] leading-relaxed text-ink-muted">{text}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">{children}</div>
        {footnote ? <p className="mt-5 font-mono text-[12px] text-ink-subtle">{footnote}</p> : null}
      </section>
    </div>
  );
}
