import type { CSSProperties } from "react";
import { cx } from "@/lib/cx";
import { AppScreen } from "./AppScreen";
import { SCREENS, type ScreenId } from "./screens";

/** One real card of the app, cut out of its picture at true size. The place is in the pixels of the screen (1440 by 900). */
export function AppCrop({ screen, x, y, w, h, className, style }: { screen: ScreenId; x: number; y: number; w: number; h: number; className?: string; style?: CSSProperties }) {
  return (
    <div aria-hidden="true" className={cx("lp-window lp-card", className)} style={{ width: w, height: h, ...style }}>
      <div className="w-[1440px]" style={{ transform: `translate(${-x}px, ${-y}px)` }}>
        <AppScreen image={SCREENS[screen].desktop} alt="" sizes="1440px" />
      </div>
    </div>
  );
}
