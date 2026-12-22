import { solarIcon } from "@/components/icons/icon";

/** The Pix mark in its official drawing (path from Simple Icons, CC0), a touch smaller than the grid so it weighs the same as the icons beside it. */
const PIX =
  "M5.283 18.36a3.505 3.505 0 0 0 2.493-1.032l3.6-3.6a.684.684 0 0 1 .946 0l3.613 3.613a3.504 3.504 0 0 0 2.493 1.032h.71l-4.56 4.56a3.647 3.647 0 0 1-5.156 0L4.85 18.36ZM18.428 5.627a3.505 3.505 0 0 0-2.493 1.032l-3.613 3.614a.67.67 0 0 1-.946 0l-3.6-3.6A3.505 3.505 0 0 0 5.283 5.64h-.434l4.573-4.572a3.646 3.646 0 0 1 5.156 0l4.559 4.559ZM1.068 9.422 3.79 6.699h1.492a2.483 2.483 0 0 1 1.744.722l3.6 3.6a1.73 1.73 0 0 0 2.443 0l3.614-3.613a2.482 2.482 0 0 1 1.744-.723h1.767l2.737 2.737a3.646 3.646 0 0 1 0 5.156l-2.736 2.736h-1.768a2.482 2.482 0 0 1-1.744-.722l-3.613-3.613a1.77 1.77 0 0 0-2.444 0l-3.6 3.6a2.483 2.483 0 0 1-1.744.722H3.791l-2.723-2.723a3.646 3.646 0 0 1 0-5.156";

const place = "translate(12 12) scale(.9) translate(-12 -12)";

/** `linear` is its outline, drawn with the stroke of the other icons; `bold` is the filled mark. */
export const PixIcon = solarIcon(
  "PixIcon",
  <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
    <path d="M9.9 3.05a2.97 2.97 0 0 1 4.2 0l6.85 6.85a2.97 2.97 0 0 1 0 4.2L14.1 20.95a2.97 2.97 0 0 1-4.2 0L3.05 14.1a2.97 2.97 0 0 1 0-4.2Z" />
    <path d="M6.1 6.85h.85c.75 0 1.47.3 2 .83l2.1 2.1a1.34 1.34 0 0 0 1.9 0l2.1-2.1c.53-.53 1.25-.83 2-.83h.85M6.1 17.15h.85c.75 0 1.47-.3 2-.83l2.1-2.1a1.34 1.34 0 0 1 1.9 0l2.1 2.1c.53.53 1.25.83 2 .83h.85" />
  </g>,
  <path fill="currentColor" transform={place} d={PIX} />,
);
