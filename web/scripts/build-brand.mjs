// Draws the Plannu brand: the wordmark, Yel peeking over a monitor and the lockups. Run with `npm run brand`.
// Writes the files the app loads into public/brand.
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const ORANGE = "#F06424", NAVY = "#101E4C", WHITE = "#FFFFFF";
// Colors of the monitor on the navy background.
const DARK = { frame: "#8EA4F0", stand: "#5C74D6", screen: WHITE, bar: "#AEBDF3" };

// And on white: the same drawing with a navy monitor.
const LIGHT = { frame: NAVY, stand: NAVY, screen: WHITE, bar: "#AEBDF3" };

const round = (n) => +n.toFixed(2);
const path = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
const rect = (x, y, w, h, r, fill) => `<rect x="${round(x)}" y="${round(y)}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const svg = ([x, y, w, h], body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${[x, y, w, h].map(round).join(" ")}" width="${round(w)}" height="${round(h)}">${body}</svg>\n`;

// ---------------------------------------------------------------- Yel

const BODY = "M 37 63 C 31 51 31 27 40 22 C 48 18 57 37 64 39 C 72 36 82 18 90 23 C 100 28 94 50 94 60 C 111 72 118 96 115 120 C 113 139 100 148 66 148 C 34 148 20 140 18 121 C 15 97 23 76 37 63 Z";
const face = (dy) =>
  rect(46, 81 + dy, 10, 21, 5, NAVY) + rect(77, 81 + dy, 10, 21, 5, NAVY) +
  `<path d="M58 ${112 + dy}C63 ${117 + dy} 70 ${117 + dy} 76 ${112 + dy}" fill="none" stroke="${NAVY}" stroke-width="3.2" stroke-linecap="round"/>`;

/** Yel alone, the browser and phone icon. */
const yel =
  path("M 23 92 C 7 85 3 93 9 102 L 23 110 Z", ORANGE) + path("M 109 94 C 123 83 131 91 124 101 L 112 111 Z", ORANGE) + path(BODY, ORANGE) +
  rect(39, 138, 19, 15, 7.5, ORANGE) + rect(80, 138, 19, 15, 7.5, ORANGE) + face(0);

/** Yel peeking over a monitor with a chart. */
const SYMBOL_BOX = [2, 4, 130, 179];
const BARS = [14, 24, 19, 33, 42];
const yelMonitor = (t) =>
  `<g transform="translate(0 -17)">${path(BODY, ORANGE)}${face(-9)}</g>` +
  rect(58, 160, 18, 18, 0, t.stand) + rect(40, 174, 54, 9, 4.5, t.stand) +
  rect(2, 92, 130, 74, 12, t.frame) + rect(10, 100, 114, 58, 6, t.screen) +
  BARS.map((h, i) => rect(22 + i * 19.5, 150 - h, 13, h, 2.5, i === BARS.length - 1 ? ORANGE : t.bar)).join("") +
  [26, 108].map((x) => `<ellipse cx="${x}" cy="92" rx="9.5" ry="7.4" fill="${ORANGE}"/>`).join("");

// ---------------------------------------------------------------- wordmark

// "plannu" from Space Grotesk Bold (SIL OFL), tightened and turned into outlines, with an orange dot at the end.
// y = 0 is the top of the lowercase letters and y = 110 the baseline.
const LETTERS = "M0 154.35V0H27.5V13.31H31.49Q35.26 6.88 43.25 1.89Q51.23 -3.1 66.09 -3.1Q79.4 -3.1 90.71 3.44Q102.02 9.98 108.89 22.62Q115.77 35.26 115.77 53.23V56.77Q115.77 74.74 108.89 87.38Q102.02 100.02 90.71 106.56Q79.4 113.1 66.09 113.1Q56.11 113.1 49.34 110.78Q42.58 108.45 38.48 104.79Q34.38 101.13 31.94 97.36H27.94V154.35ZM57.66 88.71Q70.75 88.71 79.28 80.39Q87.82 72.08 87.82 56.11V53.89Q87.82 37.92 79.17 29.61Q70.52 21.29 57.66 21.29Q44.8 21.29 36.15 29.61Q27.5 37.92 27.5 53.89V56.11Q27.5 72.08 36.15 80.39Q44.8 88.71 57.66 88.71ZM134.49 110V-45.24H162.44V110ZM220.64 113.1Q208.88 113.1 199.57 109Q190.25 104.9 184.82 97.03Q179.39 89.15 179.39 77.84Q179.39 66.53 184.82 58.88Q190.25 51.23 199.9 47.35Q209.55 43.47 221.97 43.47H252.13V37.26Q252.13 29.5 247.25 24.51Q242.37 19.52 231.73 19.52Q221.3 19.52 216.2 24.28Q211.1 29.05 209.55 36.59L183.82 27.94Q186.48 19.52 192.36 12.53Q198.24 5.54 208.11 1.22Q217.98 -3.1 232.17 -3.1Q253.9 -3.1 266.54 7.76Q279.19 18.63 279.19 39.25V80.28Q279.19 86.94 285.4 86.94H294.27V110H275.64Q267.43 110 262.11 106.01Q256.79 102.02 256.79 95.36V95.14H252.57Q251.69 97.8 248.58 102.13Q245.48 106.45 238.82 109.78Q232.17 113.1 220.64 113.1ZM225.52 90.48Q237.27 90.48 244.7 83.94Q252.13 77.4 252.13 66.53V64.31H223.96Q216.2 64.31 211.77 67.64Q207.33 70.97 207.33 76.96Q207.33 82.94 211.99 86.71Q216.65 90.48 225.52 90.48ZM307.67 110V0H335.17V14.42H339.16Q341.82 8.65 349.14 3.44Q356.46 -1.77 371.32 -1.77Q384.18 -1.77 393.83 4.1Q403.48 9.98 408.8 20.29Q414.12 30.6 414.12 44.35V110H386.18V46.57Q386.18 34.15 380.08 27.94Q373.98 21.73 362.67 21.73Q349.81 21.73 342.71 30.27Q335.61 38.81 335.61 54.11V110ZM437.28 110V0H464.78V14.42H468.77Q471.44 8.65 478.75 3.44Q486.07 -1.77 500.93 -1.77Q513.79 -1.77 523.44 4.1Q533.09 9.98 538.41 20.29Q543.73 30.6 543.73 44.35V110H515.79V46.57Q515.79 34.15 509.69 27.94Q503.59 21.73 492.28 21.73Q479.42 21.73 472.32 30.27Q465.23 38.81 465.23 54.11V110ZM608.81 111.77Q595.95 111.77 586.3 105.9Q576.65 100.02 571.33 89.6Q566.01 79.17 566.01 65.65V0H593.95V63.43Q593.95 75.85 600.05 82.06Q606.15 88.27 617.46 88.27Q630.32 88.27 637.42 79.73Q644.52 71.19 644.52 55.89V0H672.46V110H644.96V95.58H640.97Q638.31 101.13 630.99 106.45Q623.67 111.77 608.81 111.77Z";
const NAME = { width: 720, bottom: 154.5 };
const name = (color) => path(LETTERS, color) + `<circle cx="702" cy="92.5" r="17.5" fill="${ORANGE}"/>`;

// ---------------------------------------------------------------- lockups

const placeSymbol = (theme, x, y, scale) => `<g transform="translate(${round(x)} ${round(y)}) scale(${scale}) translate(${-SYMBOL_BOX[0]} ${-SYMBOL_BOX[1]})">${yelMonitor(theme)}</g>`;
const symbol = (theme) => svg(SYMBOL_BOX, yelMonitor(theme));
const horizontal = (theme, color) => {
  const scale = 1.8, top = -128, left = SYMBOL_BOX[2] * scale + 42;
  return svg([0, top, left + NAME.width, SYMBOL_BOX[3] * scale], placeSymbol(theme, 0, top, scale) + `<g transform="translate(${left} 0)">${name(color)}</g>`);
};

// ---------------------------------------------------------------- files

mkdirSync("public/brand", { recursive: true });
// What the app loads on navy; the landing page has the header on white and uses the light one there. The native apps will get their own formats from here when they exist.
writeFileSync("public/brand/plannu-logo.svg", horizontal(DARK, WHITE));
writeFileSync("public/brand/plannu-logo-light.svg", horizontal(LIGHT, NAVY));
writeFileSync("public/brand/plannu-symbol.svg", symbol(DARK));
const appleIcon = svg([-34, -17, 202, 202], rect(-34, -17, 202, 202, 0, NAVY) + yel);
await sharp(Buffer.from(appleIcon), { density: 300 }).resize(180, 180).png().toFile("src/app/apple-icon.png");
