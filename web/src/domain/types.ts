import type { IsoDate, YearMonth } from "./dates";

type TxType = "expense" | "income" | "transfer" | "adjustment" | "invoice_payment";
type CategoryKind = "expense" | "income" | "system";

export type Account = {
  id: string;
  name: string;
  institution: string | null;
  kind: string;
  color: string | null;
  archived: number;
  hide_balance: number;
  include_in_total: number;
  position: number;
  balance_cents: number;
  /** Balance counting what is still pending until the end of the viewed month. */
  forecast_cents: number;
};

export type Card = {
  id: string;
  name: string;
  institution: string | null;
  color: string | null;
  limit_cents: number;
  closing_day: number;
  due_day: number;
  payment_account_id: string | null;
  archived: number;
  position: number;
};

export type CardSummary = Card & {
  current_invoice: YearMonth;
  current_total_cents: number;
  current_paid_cents: number;
  available_cents: number;
};

export type Category = {
  id: string;
  name: string;
  kind: CategoryKind;
  color: string;
  icon: string;
  parent_id: string | null;
  archived: number;
  system_key: string | null;
};

export type Tag = { id: string; name: string; usage: number };

export type Transaction = {
  id: string;
  type: TxType;
  description: string;
  amount_cents: number;
  date: IsoDate;
  purchase_date: IsoDate;
  paid: number;
  account_id: string | null;
  to_account_id: string | null;
  card_id: string | null;
  invoice_month: YearMonth | null;
  category_id: string | null;
  notes: string | null;
  series_id: string | null;
  series_kind: "installment" | "fixed" | null;
  installment_number: number | null;
  installment_total: number | null;
  tag_ids: string | null;
  /** Made on the reserve page. */
  reserve_kind?: "deposit" | "withdrawal" | "yield" | null;
  /** Made on the investments page; amount, date and accounts are changed there. */
  investment_kind?: "buy" | "sell" | "dividend" | "gain" | null;
  /** Where an expense counts in the budget (see `placeOfRow`); null = in no part. */
  budget_rule?: "part" | "free" | null;
  budget_part_id?: string | null;
  /** Only on listed rows; read `listAttachments` when it is missing. */
  attachment_count?: number;
};

/** A file of a lançamento, without its content (served by /api/attachments/[id]). */
export type Attachment = { id: string; transaction_id: string; name: string; mime: string; size: number; created_at: string };

export type Invoice = {
  card_id: string;
  month: YearMonth;
  /** Includes `carried_cents`. */
  total_cents: number;
  /** Balance carried from the previous bill (negative = still owed, positive = credit). */
  carried_cents: number;
  /** Paid, plus any remainder moved to the next bill (`moved_cents`). */
  paid_cents: number;
  /** Unpaid remainder passed on to the next bill (negative = overpayment credit passed on). */
  moved_cents: number;
  closing_date: IsoDate;
  due_date: IsoDate;
};
