import { useEffect, useRef } from "react";

// Yel looking over the top edge of the card, paws on it. The silhouette is the head and paws of web/public/brand/plannu-symbol.svg.
// One gesture, no loop: he rises when the page opens, blinks once, then looks at the field in focus (and blinks as it takes focus).

const BODY = "M 37 63 C 31 51 31 27 40 22 C 48 18 57 37 64 39 C 72 36 82 18 90 23 C 100 28 94 50 94 60 C 111 72 118 96 115 120 C 113 139 100 148 66 148 C 34 148 20 140 18 121 C 15 97 23 76 37 63 Z";
const MAX_GAZE = 3.2;

export function PeekYel({ className }: { className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const eyes = useRef<SVGGElement>(null);
  const lids = useRef<SVGGElement>(null);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const blink = () => lids.current?.animate([{ transform: "scaleY(1)" }, { transform: "scaleY(0.08)", offset: 0.45 }, { transform: "scaleY(1)" }], { duration: 220, easing: "ease-in-out" });
    const look = (target: Element | null) => {
      const group = eyes.current;
      const box = svg.current?.getBoundingClientRect();
      if (!group || !box) return;
      let x = 0;
      let y = 0;
      if (target instanceof HTMLElement && target.matches("input, select, textarea, button, a")) {
        const rect = target.getBoundingClientRect();
        x = Math.max(-1, Math.min(1, (rect.left + rect.width / 2 - (box.left + box.width / 2)) / 220)) * MAX_GAZE;
        y = MAX_GAZE * 0.9;
      }
      group.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`;
    };
    const onFocusIn = (event: FocusEvent) => {
      blink();
      look(event.target as Element);
    };
    const onFocusOut = () => look(null);

    const first = window.setTimeout(() => {
      blink();
      if (document.activeElement && document.activeElement !== document.body) look(document.activeElement);
    }, 1100);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      window.clearTimeout(first);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  return (
    <div className={`scn-peek ${className ?? ""}`} aria-hidden="true">
      <svg ref={svg} viewBox="2 4 130 98" width="130" height="98" className="scn-peek-body">
        <path d={BODY} transform="translate(0 -17)" fill="#F06424" />
        <g ref={eyes} className="scn-eyes">
          <g ref={lids} className="scn-lids" fill="#101E4C">
            <rect x="46" y="55" width="10" height="21" rx="5" />
            <rect x="77" y="55" width="10" height="21" rx="5" />
          </g>
        </g>
        <path d="M58 86C63 91 70 91 76 86" fill="none" stroke="#101E4C" strokeWidth="3.2" strokeLinecap="round" />
        <ellipse cx="21" cy="94" rx="10.5" ry="8" fill="#F06424" className="scn-paw" />
        <ellipse cx="113" cy="94" rx="10.5" ry="8" fill="#F06424" className="scn-paw" />
      </svg>
    </div>
  );
}
