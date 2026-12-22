"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { GithubMark } from "./GithubMark";
import { COLUMNS, yelGrid } from "./yel-grid";

const CELLS = yelGrid();

/**
 * Yel in the squares of a contribution graph, with the GitHub pill below him. The squares of his body light up slowly the first
 * time the grid is on screen and stay lit: nothing loops. Without script, or with reduced motion, he is already lit.
 */
export function YelGrid({ pill, alt }: { pill: string; alt: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const light = () => el.setAttribute("data-lit", "");
    if (typeof IntersectionObserver === "undefined") return light();
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        light();
        watch.disconnect();
      },
      { threshold: 0.45 },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  return (
    <div ref={box} className="lp-art relative mx-auto aspect-square w-full max-w-[400px]" role="img" aria-label={alt}>
      <div className="lp-grid" style={{ "--cols": COLUMNS } as CSSProperties} aria-hidden="true">
        {CELLS.map((cell, index) => (
          <i key={index} className="lp-cell" data-level={cell.level} style={cell.delay ? ({ "--delay": `${cell.delay}s` } as CSSProperties) : undefined} />
        ))}
      </div>
      <p className="lp-pill absolute top-[80%] left-1/2 -translate-x-1/2 -translate-y-1/2" aria-hidden="true">
        <GithubMark size={20} />
        <span className="font-mono">{pill}</span>
      </p>
    </div>
  );
}
