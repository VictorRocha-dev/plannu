import type { CSSProperties } from "react";
import { cx } from "@/lib/cx";

type Props = {
  /** 0 to 100. Decimals move the bar; the announced value is rounded down. */
  percent: number;
  /** Where the bar starts when it appears, to show a change. */
  from?: number;
  thin?: boolean;
  className?: string;
};

/** Share of the target already saved. It slides to a new value. */
export function ProgressBar({ percent, from = percent, thin = false, className }: Props) {
  return (
    <div role="progressbar" aria-label="Progresso da reserva" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(percent)} className={cx("overflow-hidden rounded-full bg-surface-muted", thin ? "h-2" : "h-3", className)}>
      <div
        className={cx("h-full w-(--to) rounded-full bg-accent transition-[width] duration-1000 ease-[cubic-bezier(.3,.8,.3,1)] motion-reduce:delay-0 starting:w-(--from)", from !== percent && "delay-500")}
        style={{ "--to": `${percent}%`, "--from": `${from}%` } as CSSProperties}
      />
    </div>
  );
}
