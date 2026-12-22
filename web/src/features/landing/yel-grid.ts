// Yel drawn with the squares of a contribution graph. The bright squares are his body, the dark ones his eyes and smile; the
// rest is a faint field. It is only a drawing: no square stands for any activity.

/** X body, E eyes and smile, . nothing. 20 columns, mirrored around the middle. */
const FIGURE = [
  "....................",
  ".....XX......XX.....",
  ".....XXX....XXX.....",
  "....XXXXXXXXXXXX....",
  "...XXXXXXXXXXXXXX...",
  "...XXXXXXXXXXXXXX...",
  "...XXXXEXXXXEXXXX...",
  "...XXXXEXXXXEXXXX...",
  "..XXXXXXXXXXXXXXXX..",
  "..XXXXXXEXXEXXXXXX..",
  "...XXXXXXEEXXXXXX...",
  "...XXXXXXXXXXXXXX...",
  "....XXXXXXXXXXXX....",
  ".....XXXXXXXXXX.....",
  ".....XXX....XXX.....",
  "....................",
  "....................",
  "....................",
  "....................",
  "....................",
] as const;

/** 0 faint, 1 and 2 a little lighter, 3 Yel's body, 4 his eyes and smile. */
export type Level = 0 | 1 | 2 | 3 | 4;
export type Cell = { level: Level; /** Seconds after the grid is reached, for the squares of Yel that light up. */ delay: number };

export const COLUMNS = FIGURE[0].length;

// A fixed scatter, so the server and the browser draw the same field.
const scatter = (row: number, col: number): Level => {
  const n = (row * 131 + col * 71 + row * col * 17) % 23;
  return n < 2 ? 2 : n < 7 ? 1 : 0;
};

export function yelGrid(): Cell[] {
  return FIGURE.flatMap((line, row) =>
    [...line].map((mark, col): Cell => {
      if (mark === ".") return { level: scatter(row, col), delay: 0 };
      // Top to bottom, with a little drift sideways, so it looks like a slow wash and not a wipe.
      return { level: mark === "E" ? 4 : 3, delay: Math.round((row * 0.16 + ((col * 7) % 5) * 0.07) * 100) / 100 };
    }),
  );
}
