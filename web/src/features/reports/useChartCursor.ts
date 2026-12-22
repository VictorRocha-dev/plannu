import { useState, type KeyboardEvent, type PointerEvent } from "react";

/** Highlighted period of a chart split in `count` equal columns, by pointer or arrow keys. `cursorProps` go on the plot area. */
export function useChartCursor(count: number) {
  const [active, setActive] = useState<number | null>(null);
  const select = (i: number) => setActive(Math.min(count - 1, Math.max(0, i)));

  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    select(Math.floor(((event.clientX - box.left) / box.width) * count));
  };
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const from = active ?? 0;
    const target = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: count - 1 }[event.key];
    if (event.key === "Escape") setActive(null);
    if (target === undefined) return;
    event.preventDefault();
    select(target);
  };

  return {
    active,
    cursorProps: {
      tabIndex: 0,
      role: "group",
      onPointerMove: follow,
      onPointerDown: follow,
      onPointerLeave: (event: PointerEvent<HTMLDivElement>) => {
        if (event.pointerType === "mouse") setActive(null);
      },
      onFocus: () => setActive((current) => current ?? 0),
      onBlur: () => setActive(null),
      onKeyDown: move,
    },
  };
}
