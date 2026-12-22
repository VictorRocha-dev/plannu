import { DatabaseIcon, GlobalIcon, LockIcon, MailIcon, MonitorIcon, type IconType } from "@/components/icons";
import { cx } from "@/lib/cx";
import { DEPLOY } from "./content";
import { TYPE, WRAP } from "./layout";

const ICONS: Record<(typeof DEPLOY.steps)[number]["id"], IconType> = { machine: MonitorIcon, address: GlobalIcon, login: MailIcon, secrets: LockIcon, backup: DatabaseIcon };

/** From the visitor's computer to a server on the internet: what is still to be done, in order, on one line. */
export function Deploy() {
  return (
    <div className={cx(WRAP, "pt-10 pb-16 sm:pb-20 lg:pt-0")}>
      <div className="grid items-end gap-x-16 gap-y-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <h3 className={TYPE.h3}>{DEPLOY.title}</h3>
        <p className={cx(TYPE.body, "text-ink-muted")}>{DEPLOY.lead}</p>
      </div>
      <ol className="mt-8 grid xl:grid-cols-5">
        {DEPLOY.steps.map((step, index) => {
          const Icon = ICONS[step.id];
          const last = index === DEPLOY.steps.length - 1;
          return (
            <li key={step.id} className={cx("relative max-xl:pl-16", !last && "max-xl:pb-7 xl:pr-6")}>
              {/* The way from this step to the next: down on a phone, to the right beside the others. */}
              {last ? null : <span aria-hidden="true" className="absolute bg-line-strong max-xl:top-11 max-xl:bottom-0 max-xl:left-[21.5px] max-xl:w-px xl:top-[21.5px] xl:right-0 xl:left-11 xl:h-px" />}
              <span aria-hidden="true" className="grid size-11 place-items-center rounded-full border border-line-strong bg-surface text-ink max-xl:absolute max-xl:top-0 max-xl:left-0">
                <Icon className="size-5" />
              </span>
              <h4 className="text-[16.5px] leading-[1.3] font-semibold tracking-[-0.01em] text-ink max-xl:pt-2.5 xl:mt-4">{step.title}</h4>
              <p className="mt-1.5 text-[14.5px] leading-[1.5] text-pretty text-ink-muted">
                {step.text}
                {"code" in step ? (
                  <>
                    {" "}
                    <code className="font-mono text-[12.5px] break-words text-ink">{step.code}</code>.
                  </>
                ) : null}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
