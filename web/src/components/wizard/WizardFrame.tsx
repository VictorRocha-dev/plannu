import { useEffect, useId, useRef, type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import type { YelScene } from "@/components/brand/YelActor";
import { pageClasses, panelClasses } from "@/components/layout/Page";
import { Button } from "@/components/ui/Button";
import { cx } from "@/lib/cx";
import { Stage } from "./Stage";
import css from "./wizard.module.css";

type Props = {
  /** What the wizard makes, in small above the question. */
  name: string;
  scene: YelScene;
  line: string;
  /** Where the person is in the sequence. Null while editing, which has none. */
  progress: { number: number; total: number } | null;
  /** Changes with every screen: each one comes in from the side of `direction` and takes the focus. */
  screen: string;
  direction: 1 | -1;
  /** The first screen does not take the focus when the page has just loaded. */
  focusFirst: boolean;
  title: string;
  done: boolean;
  error: string | null;
  pending: boolean;
  valid: boolean;
  submitLabel: string;
  onSubmit: () => void;
  /** Ghost button at the start of the footer. */
  back: { label: string; onClick: () => void } | null;
  children: ReactNode;
};

/** The frame of every step by step with Yel: him on one side, one question at a time on the other. */
export function WizardFrame({ name, scene, line, progress, screen, direction, focusFirst, title, done, error, pending, valid, submitLabel, onSubmit, back, children }: Props) {
  const panelRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lineId = useId();

  // Each screen starts at its title. The first one of a page that has just loaded does not take the focus.
  const shown = useRef<string | null>(focusFirst ? null : screen);
  useEffect(() => {
    if (shown.current === screen) return;
    shown.current = screen;
    headingRef.current?.focus({ preventScroll: true });
    panelRef.current?.scrollIntoView({ block: "start" });
  }, [screen]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (done || (valid && !pending)) onSubmit();
  };

  /** The title takes the focus on every step, so Enter goes on from there too. A key held down does not. */
  const submitFromTitle = (e: KeyboardEvent<HTMLHeadingElement>) => {
    if (e.key === "Enter" && !e.repeat) e.currentTarget.closest("form")?.requestSubmit();
  };

  return (
    <div className={pageClasses}>
      <section ref={panelRef} className={cx(panelClasses, "grid scroll-mt-5 overflow-clip p-0! lg:scroll-mt-7 lg:grid-cols-[minmax(320px,2fr)_3fr]")}>
        <Stage scene={scene} line={line} lineId={lineId} celebrating={done} />
        <form noValidate onSubmit={submit} className="flex min-w-0 flex-col px-5 pt-5 sm:px-8 sm:pb-8 lg:min-h-[624px] lg:px-12 lg:pt-9 lg:pb-9">
          <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col">
            <header>
              <div className="flex items-center justify-between gap-4 text-[14px] leading-5 text-ink-muted">
                <h1 className="font-medium">{name}</h1>
                {progress && !done ? (
                  <p className="num whitespace-nowrap">
                    Passo {progress.number} de {progress.total}
                  </p>
                ) : null}
              </div>
              {progress ? (
                <div aria-hidden="true" className="mt-3 flex gap-1.5">
                  {Array.from({ length: progress.total }, (_, i) => (
                    <span key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                      <span className={cx("block h-full origin-left rounded-full bg-accent transition-transform duration-500 ease-out motion-reduce:transition-none", i < progress.number ? "scale-x-100" : "scale-x-0")} />
                    </span>
                  ))}
                </div>
              ) : null}
            </header>

            <div key={screen} className={cx(css.step, "mt-6 flex flex-col gap-6 pb-7 max-sm:[&_input]:scroll-mb-28")} style={{ "--from": `${direction * 28}px` } as CSSProperties}>
              <h2
                ref={headingRef}
                tabIndex={-1}
                aria-describedby={lineId}
                onKeyDown={submitFromTitle}
                className="-mb-2 text-[24px] leading-8 font-semibold tracking-tight text-ink outline-none sm:text-[28px] sm:leading-9"
              >
                {title}
              </h2>
              {children}
            </div>

            {/* Always at hand on phones; at the end of the step elsewhere. */}
            <footer className="mt-auto max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-5 max-sm:border-t max-sm:border-line max-sm:bg-surface max-sm:px-5 max-sm:py-3">
              {error ? (
                <p role="alert" className="mb-3 text-[14px] font-medium text-danger">
                  {error}
                </p>
              ) : null}
              <div className="flex items-center justify-between gap-3">
                {back ? (
                  <Button size="lg" variant="ghost" className="sm:-ml-6" disabled={pending} onClick={back.onClick}>
                    {back.label}
                  </Button>
                ) : null}
                {/* The second click of a double click would answer the next step. */}
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="max-sm:flex-1 sm:min-w-44"
                  loading={pending}
                  disabled={!valid}
                  onClick={(e) => {
                    if (e.detail > 1) e.preventDefault();
                  }}
                >
                  {submitLabel}
                </Button>
              </div>
            </footer>
          </div>
        </form>
      </section>
    </div>
  );
}
