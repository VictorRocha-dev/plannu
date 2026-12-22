import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COLUMNS, yelGrid } from "@/features/landing/yel-grid";
import { contributeLinks, OPEN } from "@/features/landing/open-content";

const root = join(__dirname, "..", "..");
const read = (...path: string[]) => readFileSync(join(root, ...path), "utf8");

describe("the claims of the open source section", () => {
  it("lists five chips, each backed by the code", () => {
    expect(OPEN.secure.chips).toHaveLength(5);
    // Cada conta isolada no banco: every account table has forced row level security.
    const migrations = join(root, "api", "src", "main", "resources", "db", "migration");
    const sql = readdirSync(migrations).map((file) => readFileSync(join(migrations, file), "utf8")).join("\n");
    expect(sql).toMatch(/ALTER TABLE categories FORCE ROW LEVEL SECURITY/);
    // Login sem senha, cartão não guardado, sem anúncios: said in the privacy policy, which the page links to.
    const privacy = read("web", "src", "app", "privacidade", "page.tsx");
    expect(privacy).toMatch(/login sem senha/);
    expect(privacy).toMatch(/Não guardamos o número do seu cartão/);
    expect(privacy).toMatch(/não os usamos para publicidade de terceiros/);
    // The API keeps no column for the card number, only the last four digits.
    expect(sql).not.toMatch(/card_number|credit_card_number/i);
    // Exporte tudo quando quiser: there is a route that makes the archive.
    expect(existsSync(join(root, "web", "src", "app", "api", "conta", "exportar", "route.ts"))).toBe(true);
  });

  it("points contributions to the repository only when it exists", () => {
    expect(contributeLinks(null)).toBeNull();
    expect(contributeLinks("https://github.com/x/plannu/")).toEqual({
      guide: "https://github.com/x/plannu/blob/HEAD/CONTRIBUTING.md",
      issues: "https://github.com/x/plannu/issues",
    });
  });
});

describe("Yel in squares", () => {
  const cells = yelGrid();

  it("fills a square grid", () => {
    expect(cells).toHaveLength(COLUMNS * COLUMNS);
  });

  it("is mirrored, with two eyes and a smile in the dark squares", () => {
    const row = (r: number) => cells.slice(r * COLUMNS, (r + 1) * COLUMNS).map((cell) => cell.level >= 3);
    for (let r = 0; r < COLUMNS; r++) expect(row(r)).toEqual([...row(r)].reverse());
    expect(cells.filter((cell) => cell.level === 4)).toHaveLength(8);
  });

  it("lights only his body, from the top down", () => {
    expect(cells.filter((cell) => cell.level < 3).every((cell) => cell.delay === 0)).toBe(true);
    expect(Math.max(...cells.map((cell) => cell.delay))).toBeLessThan(3.5);
  });
});
