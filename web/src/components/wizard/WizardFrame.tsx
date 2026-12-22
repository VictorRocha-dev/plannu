import { useEffect, useId, useRef, type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import type { YelScene } from "@/components/brand/YelActor";
import type { YelSceneVariant } from "@/components/brand/YelScene";
import { pageClasses, panelClasses } from "@/components/layout/Page";
import { Button } from "@/components/ui/Button";
import { cx } from "@/lib/cx";
import { Stage } from "./Stage";
import css from "./wizard.module.css";

type Props = {
  /** What the wizard makes, in small above the question. */
  name: string;
  scene: YelScene;
  /** A lively loop of the shared Yel scene in place of `scene` (the last screen of a flow). */
  loop?: YelSceneVariant;
  /** A page of its own (no app menu around it): the card uses nearly the whole screen, and all of it on phones. */
  standalone?: boolean;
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
  /** Ghost button beside the main one: goes on without answering this step. */
  skip?: { label: string; onClick: () => void } | null;
  /** Small button in the header that leaves the whole sequence. */
  leave?: { label: string; onClick: () => void } | null;
  children: ReactNode;
};

/** The frame of every step by step with Yel: him on one side, one question at a time on the other. */
export function WizardFrame({ name, scene, loop, standalone = false, line, progress, screen, direction, focusFirst, title, done, error, pending, valid, submitLabel, onSubmit, back, skip, leave, children }: Props) {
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
    <div className={standalone ? "yv-rise mx-auto w-full max-w-[1680px] sm:px-6 sm:py-6 lg:px-10 lg:py-8" : pageClasses}>
      <section
        ref={panelRef}
        className={cx(panelClasses, "grid scroll-mt-5 overflow-clip p-0! lg:scroll-mt-7 lg:grid-cols-[minmax(320px,2fr)_3fr]", standalone && "max-sm:rounded-none max-sm:border-x-0 lg:min-h-[calc(100dvh-10.5rem)]")}
      >
        <Stage scene={scene} line={line} lineId={lineId} celebrating={done} loop={loop} />
        <form noValidate onSubmit={submit} className={cx("flex min-w-0 flex-col px-5 pt-5 sm:px-8 sm:pb-8 lg:px-12 lg:pt-9 lg:pb-9", standalone ? "" : "lg:min-h-[624px]")}>
          <div className={cx("mx-auto flex w-full flex-1 flex-col", standalone ? "max-w-[680px]" : "max-w-[560px]")}>
            <header>
              <div className="flex items-center justify-between gap-4 text-[14px] leading-5 text-ink-muted">
                <h1 className="font-medium">{name}</h1>
                <div className="flex items-center gap-3">
                  {progress && !done ? (
                    <p className="num whitespace-nowrap">
                      Passo {progress.number} de {progress.total}
                    </p>
                  ) : null}
                  {leave && !done ? (
                    <button type="button" disabled={pending} onClick={leave.onClick} className="-my-2 rounded-lg px-2 py-2 font-medium text-ink-muted underline-offset-2 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50">
                      {leave.label}
                    </button>
                  ) : null}
                </div>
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
              {/* Phones have no room for three buttons in a row: the skip goes above them. */}
              {skip ? (
                <button type="button" disabled={pending} onClick={skip.onClick} className="mx-auto mb-2 flex h-10 items-center rounded-lg px-3 text-[14.5px] font-semibold text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50 sm:hidden">
                  {skip.label}
                </button>
              ) : null}
              <div className="flex items-center justify-between gap-3">
                {back ? (
                  <Button size="lg" variant="ghost" className="sm:-ml-6" disabled={pending} onClick={back.onClick}>
                    {back.label}
                  </Button>
                ) : null}
                <div className={cx("flex items-center gap-2 max-sm:flex-1", !back && "max-sm:w-full")}>
                {skip ? (
                  <Button size="lg" variant="ghost" className="max-sm:hidden" disabled={pending} onClick={skip.onClick}>
                    {skip.label}
                  </Button>
                ) : null}
                {/* The second click of a double click would answer the next step. */}
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="max-sm:min-w-0 max-sm:flex-1 sm:min-w-44"
                  loading={pending}
                  disabled={!valid}
                  onClick={(e) => {
                    if (e.detail > 1) e.preventDefault();
                  }}
                >
                  {submitLabel}
                </Button>
                </div>
              </div>
            </footer>
          </div>
        </form>
      </section>
    </div>
  );
}
