import { useLayoutEffect, useState } from "react";

type Size = { width: number; height: number };

/**
 * The size of a chart's plot in CSS pixels, kept up to date as it resizes: put `ref` on the plot. The lines are drawn in these
 * real pixels, since a viewBox stretched with `preserveAspectRatio="none"` blurs the fill and can drop the stroke when there
 * are few points. Zero until the plot is measured, so nothing is drawn on the server.
 */
export function usePlotSize<T extends HTMLElement>(): [ref: (el: T | null) => void, size: Size] {
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      setSize((current) => (current.width === box.width && current.height === box.height ? current : { width: box.width, height: box.height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  return [setEl, size];
}
