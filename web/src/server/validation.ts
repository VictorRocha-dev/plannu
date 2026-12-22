// @ts-nocheck -- legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import { z } from "zod";
import type { MonthValues } from "@/domain/budget";
import { ASSET_CLASSES, FIXED_PRODUCTS, INDEX_KINDS } from "@/domain/investments";
import { MAX_FILES, MAX_ROWS, type WireFile } from "@/domain/import/b3";
import { MAX_STATEMENT_ROWS } from "@/domain/import/statement";
import type { CsvMapping } from "@/domain/import/statement-csv";
import { MAX_MILESTONES, WITHDRAW_REASONS } from "@/domain/reserve";
import type { AppointmentInput } from "./appointments";
import type { BudgetInput } from "./budget";
import type { CommitInput } from "./import/statements";
import type { InvestmentInput, InvestmentMoveInput, NewInvestmentAccount } from "./investments";
import { InputError, type AccountInput, type BulkOp, type CardInput, type CategoryInput, type Origin, type Scope, type TransactionInput, type TransactionPatch } from "./mutations";
import type { Preferences } from "./preferences";
import type { MoveInput, NewReserveAccount, ReserveInput } from "./reserve";
import type { InvoicePaymentPatch } from "./transactions-repo";
import type { FavoriteInput } from "./watchlist";

// What the browser may send to the server actions: types, lengths and counts. The rules of the data itself (a card needs
// a closing day, a transfer two accounts...) stay where they were, in the functions that save it.

/** Parses an action's input; anything else is refused with one message, before the database is touched. */
export function check<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new InputError("Dados inválidos. Confira os campos e tente de novo.");
  return parsed.data;
}

const MAX_CENTS = 1e13;
const MAX_IDS = 5000;

export const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const optionalId = id.optional();
export const ids = z.array(id).max(MAX_IDS);
export const flag = z.boolean();
export const cents = z.number().int().min(-MAX_CENTS).max(MAX_CENTS);
const real = z.number().finite();
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const yearMonth = z.string().regex(/^\d{4}-\d{2}$/);
const text = (max: number) => z.string().max(max);
const name = text(200);
const color = text(32);
const optionalText = (max: number) => text(max).nullish();

export const scope = z.enum(["one", "future", "all"]) satisfies z.ZodType<Scope>;
const periodicity = z.enum(["daily", "weekly", "biweekly", "monthly", "bimonthly", "quarterly", "semiannual", "yearly"]);
const originShape = z.discriminatedUnion("type", [z.object({ type: z.literal("account"), id }), z.object({ type: z.literal("card"), id })]);
const origin: z.ZodType<Origin> = originShape;
const budgetPlace = z.union([id, z.literal("free"), z.null()]);
const tagIds = z.array(id).max(200);
const newTags = z.array(text(60)).max(50);

export const transactionInput: z.ZodType<TransactionInput> = z.object({
  kind: z.enum(["expense", "income", "transfer"]),
  description: text(500),
  amount_cents: cents,
  date: isoDate,
  paid: z.boolean(),
  origin,
  to_account_id: id.nullish(),
  category_id: id.nullable(),
  notes: optionalText(5000),
  tag_ids: tagIds.optional(),
  new_tags: newTags.optional(),
  invoice_month: yearMonth.optional(),
  budget: budgetPlace.optional(),
  repeat: z
    .discriminatedUnion("mode", [
      z.object({ mode: z.literal("none") }),
      z.object({ mode: z.literal("fixed"), periodicity }),
      z.object({ mode: z.literal("installment"), count: z.number().int().min(1).max(1000), periodicity, value: z.enum(["total", "each"]).optional() }),
    ])
    .optional(),
});

export const transactionPatch: z.ZodType<TransactionPatch> = z.object({
  description: text(500).optional(),
  amount_cents: cents.optional(),
  date: isoDate.optional(),
  paid: z.boolean().optional(),
  origin: origin.optional(),
  to_account_id: id.nullish(),
  category_id: id.nullish(),
  notes: optionalText(5000),
  tag_ids: tagIds.optional(),
  new_tags: newTags.optional(),
  invoice_month: yearMonth.optional(),
  budget: budgetPlace.optional(),
});

export const invoicePayment = z.object({ card_id: id, month: yearMonth, account_id: id, amount_cents: cents, date: isoDate });
export const balanceAdjustment = z.object({ account_id: id, target_cents: cents, date: isoDate, description: text(500).optional() });

export const accountInput: z.ZodType<AccountInput> = z.object({
  name,
  institution: optionalText(120),
  kind: z.enum(["checking", "savings", "investment", "cash", "other"]).optional(),
  color: color.nullish(),
  include_in_total: z.boolean().optional(),
  initial_balance_cents: cents.optional(),
});

export const cardInput: z.ZodType<CardInput> = z.object({
  name,
  institution: optionalText(120),
  color: color.nullish(),
  limit_cents: cents,
  closing_day: z.number().int().min(1).max(31),
  due_day: z.number().int().min(1).max(31),
  payment_account_id: id.nullish(),
});

export const categoryInput: z.ZodType<CategoryInput> = z.object({ name, kind: z.enum(["expense", "income"]), color, icon: text(40), parent_id: id.nullish() });

export const tagName = text(60);
export const bulkOp: z.ZodType<BulkOp> = z.union([z.enum(["paid", "unpaid", "delete"]), z.object({ category_id: id.nullable() }), z.object({ budget: budgetPlace })]);

const rate = real.min(-1).max(100);
export const reserveInput: z.ZodType<ReserveInput> = z.object({
  target_cents: cents,
  extra_cents: cents,
  account_ids: z.array(id).max(100),
  yield_kind: z.enum(["cdi", "savings", "fixed", "none"]),
  cdi_share: rate,
  cdi_rate: rate,
  fixed_rate: rate,
  plan_mode: z.enum(["monthly", "date"]),
  monthly_cents: cents,
  target_month: yearMonth.nullable(),
  milestones: z.array(cents).max(MAX_MILESTONES * 2).nullable(),
});
export const newReserveAccount: z.ZodType<NewReserveAccount> = z.object({ name, institution: optionalText(120).transform((v) => v ?? null), color: color.nullish().transform((v) => v ?? null), balance_cents: cents });
export const reserveMove: z.ZodType<MoveInput> = z.object({
  kind: z.enum(["deposit", "withdrawal"]),
  amount_cents: cents,
  account_id: id,
  other_account_id: id.nullable(),
  date: isoDate,
  reason: z.enum(WITHDRAW_REASONS).nullish(),
  notes: optionalText(5000),
});
export const reserveYield = z.object({ account_id: id, amount_cents: cents });

export const newInvestmentAccount: z.ZodType<NewInvestmentAccount> = z.object({ name, institution: optionalText(120).transform((v) => v ?? null), color: color.nullish().transform((v) => v ?? null) });
const fixedTerms = z.object({ index: z.enum(INDEX_KINDS), rate: real.min(-1).max(1000), maturity: isoDate.nullable() });
export const investmentInput: z.ZodType<InvestmentInput> = z.object({
  account_id: id,
  class: z.enum(ASSET_CLASSES),
  name,
  symbol: text(40).nullable(),
  product: z.enum(FIXED_PRODUCTS).nullable(),
  terms: fixedTerms.nullable(),
});
export const investmentEdit: z.ZodType<Pick<InvestmentInput, "name" | "product" | "terms">> = z.object({ name, product: z.enum(FIXED_PRODUCTS).nullable(), terms: fixedTerms.nullable() });
export const investmentMove: z.ZodType<InvestmentMoveInput> = z.object({
  kind: z.enum(["buy", "sell", "dividend", "value"]),
  date: isoDate,
  quantity: real.min(0).max(1e12).nullable(),
  amount_cents: cents,
  closes: z.boolean().optional(),
  side: z.discriminatedUnion("type", [z.object({ type: z.literal("account"), id }), z.object({ type: z.literal("here") }), z.object({ type: z.literal("before") })]),
});

export const favoriteInput: z.ZodType<FavoriteInput> = z.object({ class: z.enum(["stock", "fii", "etf", "bdr", "crypto"]), symbol: text(40), name });

export const budgetInput: z.ZodType<BudgetInput> = z.object({
  total_cents: cents,
  parts: z.array(z.object({ id: id.nullable(), name, icon: text(40), color, kind: z.enum(["spending", "saving"]), amount_cents: cents })).max(30),
});
export const monthValues: z.ZodType<MonthValues | null> = z
  .object({ total_cents: cents, amounts: z.record(z.string().regex(/^\d{1,15}$/), cents).refine((v) => Object.keys(v).length <= 30) })
  .nullable();

export const appointmentInput: z.ZodType<AppointmentInput> = z.object({
  title: text(200),
  location: optionalText(200),
  date: isoDate,
  time: z.string().regex(/^\d{2}:\d{2}$/),
  repeat: z.enum(["none", "weekly", "monthly", "yearly"]),
});

export const preferences: z.ZodType<Preferences> = z.object({ transactionsOrder: z.enum(["asc", "desc"]), dailyBalance: z.boolean() });

export const invoicePaymentPatch: z.ZodType<InvoicePaymentPatch> = z.object({ account_id: id, amount_cents: cents, date: isoDate });

const csvMapping: z.ZodType<CsvMapping> = z.object({
  delimiter: z.enum([";", ",", "\t"]),
  skip: z.number().int().min(0).max(1000),
  header: z.boolean(),
  date: z.number().int().min(0).max(500),
  description: z.number().int().min(0).max(500),
  amount_mode: z.enum(["single", "split"]),
  amount: z.number().int().min(0).max(500).nullable(),
  debit: z.number().int().min(0).max(500).nullable(),
  credit: z.number().int().min(0).max(500).nullable(),
  date_format: z.enum(["dmy", "ymd"]),
  decimal: z.enum(["comma", "dot"]),
  invert: z.boolean(),
});
export const csvMappingJson = z
  .string()
  .max(2000)
  .transform((value, ctx) => {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "JSON inválido" });
      return z.NEVER;
    }
  })
  .pipe(csvMapping);

/** The account or card of an import, as "a12"/"c3" (forms) or as an object. */
export const importTarget: z.ZodType<Origin> = z.union([
  z
    .string()
    .regex(/^[ac]\d{1,9}$/)
    .transform((v): Origin => ({ type: v[0] === "a" ? "account" : "card", id: Number(v.slice(1)) }))
    .pipe(originShape),
  originShape,
]);

export const statementCommit: z.ZodType<CommitInput> = z.object({
  target: importTarget,
  source: z.enum(["ofx", "csv"]),
  file_name: text(300),
  invoice_month: yearMonth.nullable(),
  rows: z.array(z.object({ import_key: text(200), date: isoDate, description: text(500), amount_cents: cents, category_id: id.nullable() })).max(MAX_STATEMENT_ROWS),
  mapping: csvMapping.nullish(),
});

const index = z.number().int().min(0).max(MAX_ROWS * 4);
const maybeNumber = real.nullable();
export const wireFiles: z.ZodType<WireFile[]> = z
  .array(
    z.object({
      name: text(300),
      layout: z.enum(["movement", "trade", "csv", "position"]),
      texts: z.array(text(300)).max(MAX_ROWS * 4),
      rows: z.array(z.tuple([index, text(10), index, z.union([z.literal(0), z.literal(1)]), index, index, index, maybeNumber, maybeNumber, maybeNumber])).max(MAX_ROWS),
      positions: z.array(z.tuple([index, index, index, real])).max(MAX_ROWS),
      skipped: z.number().int().min(0).max(1e7),
    }),
  )
  .min(1)
  .max(MAX_FILES);
export const selectedKeys = z.array(text(200)).max(MAX_ROWS);

/** "Criar conta" and "Conta": a person's name. */
export const personName = z
  .string()
  .transform((v) => v.replace(/\s+/g, " ").trim())
  .pipe(z.string().min(1, "Informe seu nome.").max(80, "Use até 80 caracteres."));

export const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email());
