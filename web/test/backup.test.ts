import { copyFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { backupDatabase, backupDir, backupDue, checkDatabase, listBackups, restoreDatabase } from "@/server/backup";
import { createDb, migrate, MIGRATIONS, pendingMigrations } from "@/server/sql";

let dir: string;
let file: string;
const at = (day: number, hour = 10) => new Date(2026, 11, day, hour);
const tags = (path: string) => {
  const other = new DatabaseSync(path, { readOnly: true });
  const rows = other.prepare("SELECT name FROM tags ORDER BY name").all();
  other.close();
  return rows.map((r) => r.name);
};
const addTag = (path: string, name: string) => {
  const other = new DatabaseSync(path);
  other.prepare("INSERT INTO tags (name) VALUES (?)").run(name);
  other.close();
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "plannu-"));
  file = join(dir, "plannu.db");
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL");
  for (const migration of MIGRATIONS) db.exec(migration);
  db.close();
  addTag(file, "first");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("database backups", () => {
  it("copies what is committed, with the app still open", () => {
    const app = new DatabaseSync(file);
    app.prepare("SELECT * FROM tags").all();
    const backup = backupDatabase(file, at(12));
    expect(basename(backup)).toBe("plannu-2026-12-12-100000.db");
    addTag(file, "later");
    expect(tags(backup)).toEqual(["first"]);
    expect(checkDatabase(backup)).toBe(0);
    app.close();
  });

  it("drops only the oldest of its own files", () => {
    for (const day of [1, 2, 3]) backupDatabase(file, at(day), 2);
    writeFileSync(join(backupDir(file), "mine.db"), "");
    backupDatabase(file, at(4), 2);
    expect(readdirSync(backupDir(file)).sort()).toEqual(["mine.db", "plannu-2026-12-03-100000.db", "plannu-2026-12-04-100000.db"]);
  });

  it("is due without a copy or a day after the last one", () => {
    expect(backupDue(file, at(12))).toBe(true);
    backupDatabase(file, at(12));
    expect(backupDue(file, at(13, 9))).toBe(false);
    expect(backupDue(file, at(13, 10))).toBe(true);
  });

  it("restores a copy and keeps the database it replaced", () => {
    const backup = backupDatabase(file, at(12));
    addTag(file, "later");
    const { previous } = restoreDatabase(backup, file);
    expect(tags(file)).toEqual(["first"]);
    expect(tags(previous!)).toEqual(["first", "later"]);
  });

  it("refuses a damaged file and leaves the database alone", () => {
    const broken = join(dir, "broken.db");
    copyFileSync(backupDatabase(file, at(12)), broken);
    writeFileSync(broken, "not a database, just text that is long enough to be read as a header by mistake");
    expect(() => restoreDatabase(broken, file)).toThrow();
    expect(tags(file)).toEqual(["first"]);
    expect(listBackups(file)).toHaveLength(1);
  });
});

it("tells how many migrations an older database misses", async () => {
  const db = createDb(":memory:");
  expect(await pendingMigrations(db)).toBe(MIGRATIONS.length);
  await migrate(db);
  expect(await pendingMigrations(db)).toBe(0);
  await db.execute(`UPDATE schema_version SET version = ${MIGRATIONS.length - 1}`);
  expect(await pendingMigrations(db)).toBe(1);
});
