import { getQ } from "@/server/db";
import { authorize } from "@/server/route-guard";

// "Exportar lançamentos": every transaction as CSV (Excel-friendly: BOM, semicolon, comma decimals).
export async function GET(request: Request) {
  const { denied } = await authorize(request);
  if (denied) return denied;
  const q = await getQ();
  const rows = await q.all<Record<string, string | number | null>>(
    `SELECT t.date AS data, t.purchase_date AS data_compra, t.description AS descricao, t.amount_cents, t.type AS tipo,
       CASE WHEN t.paid = 1 THEN 'sim' ELSE 'não' END AS pago,
       a.name AS conta, d.name AS conta_destino, c.name AS cartao, t.invoice_month AS fatura,
       coalesce(p.name || ' > ', '') || g.name AS categoria,
       (SELECT group_concat(x.name, ', ') FROM transaction_tags tt JOIN tags x ON x.id = tt.tag_id WHERE tt.transaction_id = t.id) AS tags,
       CASE WHEN t.installment_total IS NOT NULL THEN t.installment_number || '/' || t.installment_total END AS parcela,
       t.notes AS observacao
     FROM transactions t
     LEFT JOIN accounts a ON a.id = t.account_id LEFT JOIN accounts d ON d.id = t.to_account_id
     LEFT JOIN cards c ON c.id = t.card_id LEFT JOIN categories g ON g.id = t.category_id LEFT JOIN categories p ON p.id = g.parent_id
     ORDER BY t.date, t.id`,
  );
  const TYPES: Record<string, string> = { expense: "Despesa", income: "Receita", transfer: "Transferência", adjustment: "Ajuste de saldo", invoice_payment: "Pagamento de fatura" };
  const header = ["Data", "Data da compra", "Descrição", "Valor", "Tipo", "Pago", "Conta", "Conta destino", "Cartão", "Fatura", "Categoria", "Tags", "Parcela", "Observação"];
  const cell = (v: string | number | null) => {
    const s = v === null ? "" : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = rows.map((r) =>
    [r.data, r.data_compra, r.descricao, (Number(r.amount_cents) / 100).toFixed(2).replace(".", ","), TYPES[String(r.tipo)] ?? r.tipo, r.pago, r.conta, r.conta_destino, r.cartao, r.fatura, r.categoria, r.tags, r.parcela, r.observacao].map(cell).join(";"),
  );
  const body = "﻿" + [header.join(";"), ...lines].join("\r\n");
  return new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="plannu-lancamentos.csv"` } });
}
