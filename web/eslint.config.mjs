import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// The SQLite layer (numeric ids) and its tests only wait to be deleted; they carry `@ts-nocheck` until then.
const legacySqlite = [
  "src/server/attachments.ts",
  "src/server/budget.ts",
  "src/server/import/b3.ts",
  "src/server/import/statements.ts",
  "src/server/mutations.ts",
  "src/server/repo.ts",
  "src/server/reports.ts",
  "src/server/reserve.ts",
  "src/server/validation.ts",
  "test/attachments.test.ts",
  "test/b3-import.test.ts",
  "test/budget-server.test.ts",
  "test/investments-server.test.ts",
  "test/report-insights.test.ts",
  "test/reserve-server.test.ts",
  "test/statement-parsers.test.ts",
  "test/tenancy.test.ts",
  "test/transaction-form.test.ts",
  "test/transactions.test.ts",
];

const eslintConfig = defineConfig([...nextVitals, ...nextTs, { files: legacySqlite, rules: { "@typescript-eslint/ban-ts-comment": "off" } }, globalIgnores([".next/**", ".next-demo/**", ".e2e/**", "test-results/**", "playwright-report/**", "out/**", "build/**", "coverage/**", "next-env.d.ts"])]);

export default eslintConfig;
