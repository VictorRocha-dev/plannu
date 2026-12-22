import type { SVGProps } from "react";

/** A simple mark for Pix: a diamond made of four corners, drawn with the same stroke as the product's icons. */
export function PixIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M12 3.2 8.6 6.6a2 2 0 0 1-1.4.6H5.6M12 3.2l3.4 3.4a2 2 0 0 0 1.4.6h1.6M12 20.8l-3.4-3.4a2 2 0 0 0-1.4-.6H5.6M12 20.8l3.4-3.4a2 2 0 0 1 1.4-.6h1.6" />
      <path d="m2.6 12 3-3a1 1 0 0 1 .7-.3m-3.7 3.3 3 3a1 1 0 0 0 .7.3M21.4 12l-3-3a1 1 0 0 0-.7-.3m3.7 3.3-3 3a1 1 0 0 1-.7.3" />
      <path d="M8.2 12h7.6" opacity="0" />
    </svg>
  );
}
