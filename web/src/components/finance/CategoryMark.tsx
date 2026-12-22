import { cx } from "@/lib/cx";
import { CategoryGlyph } from "./CategoryGlyph";

/** Category bubble: its color with the symbol in white. */
export function CategoryMark({ color, icon, size = 40, className }: { color: string | null | undefined; icon: string | null | undefined; size?: number; className?: string }) {
  return (
    <span aria-hidden="true" className={cx("grid shrink-0 place-items-center rounded-full text-white", className)} style={{ width: size, height: size, background: `#${color ?? "9ca3af"}` }}>
      {/* An even glyph size keeps it centered on whole pixels. */}
      <CategoryGlyph icon={icon} size={2 * Math.round(size * 0.27)} />
    </span>
  );
}
