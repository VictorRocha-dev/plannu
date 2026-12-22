import { brDate } from "@/domain/dates";
import type { Transaction } from "@/domain/types";

// CSV that Excel in pt-BR opens directly: BOM, semicolons and decimal comma.

const TYPE_LABELS: Record<Transaction["type"], string> = { expense: "Despesa", income: "Receita", transfer: "Transferência", adjustment: "Ajuste de saldo", invoice_payment: "Pagamento de fatura" };
const HEADER = ["Data", "Descrição", "Valor", "Tipo", "Situação", "Conta/Cartão", "Conta de destino", "Fatura", "Categoria", "Tags", "Parcela", "Observação"];

const quote = (text: string) => (/[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);

/** Text typed by the user: a leading = + - @ (or tab/CR) would run as a formula in the spreadsheet, so it gets an apostrophe. */
export const csvText = (text: string | null | undefined) => {
  const value = text ?? "";
  return quote(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);
};

export const csvAmount = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

type Lookup = (id: number | null) => { name: string } | undefined;
/** The lookups of `useLookup()`. Archived accounts and cards are not in them. */
export type CsvLookup = { account: Lookup; card: Lookup; category: Lookup; tag: (id: number) => { name: string } | undefined };

export function transactionsCsv(rows: Transaction[], refs: CsvLookup): string {
  const accountName = (id: number | null) => (id ? (refs.account(id)?.name ?? "Conta arquivada") : "");
  const lines = rows.map((t) => {
    const onCard = t.card_id !== null && t.type !== "invoice_payment";
    return [
      brDate(t.date),
      csvText(t.description),
      csvAmount(t.amount_cents),
      TYPE_LABELS[t.type],
      onCard ? "" : t.paid ? "Pago" : "Não pago",
      csvText(onCard ? (refs.card(t.card_id)?.name.trim() ?? "Cartão arquivado") : accountName(t.account_id)),
      csvText(accountName(t.to_account_id)),
      t.invoice_month ? `${t.invoice_month.slice(5)}/${t.invoice_month.slice(0, 4)}` : "",
      csvText(refs.category(t.category_id)?.name),
      csvText(
        (t.tag_ids?.split(",") ?? [])
          .map((id) => refs.tag(Number(id))?.name)
          .filter(Boolean)
          .join(", "),
      ),
      t.installment_total ? `${t.installment_number} de ${t.installment_total}` : "",
      csvText(t.notes),
    ].join(";");
  });
  return `﻿${[HEADER.join(";"), ...lines].join("\r\n")}`;
}

export function downloadCsv(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
