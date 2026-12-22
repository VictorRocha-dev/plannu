import { cx } from "@/lib/cx";
import { CategoryGlyph } from "./CategoryGlyph";

// Marks of the budget parts, for the forms and the budget screens.

/** Name of what is left outside the saved parts. */
export const FREE_NAME = "Livre";
/** Icon of "Livre", which is not a saved part. */
export const FREE_ICON = "salary";

/** Round mark of a part in its color; without one ("Livre") it is neutral. */
export function PartMark({ icon, color, size = 44, className }: { icon: string; color?: string; size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx("grid shrink-0 place-items-center rounded-full", color ? "text-white" : "bg-line text-ink", className)}
      style={{ width: size, height: size, background: color && `#${color}` }}
    >
      <CategoryGlyph icon={icon} size={2 * Math.round(size * 0.25)} />
    </span>
  );
}
