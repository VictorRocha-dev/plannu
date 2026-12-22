"use server";

import type { IsoDate, YearMonth } from "@/domain/dates";
import type { ActionResult } from "../actions";
import { apiWrite } from "./action";
import { payInvoice } from "./invoices";

// Server action of the card bills over the Spring API. Same name and answer as the one in actions.ts, with string ids.

export async function payInvoiceAction(args: { card_id: string; month: YearMonth; account_id: string; amount_cents: number; date: IsoDate }): Promise<ActionResult<void>> {
  return apiWrite(() => payInvoice(args));
}
