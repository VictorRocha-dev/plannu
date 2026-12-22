import { attachmentName, type AttachmentMime } from "@/domain/attachments";
import type { Q } from "./sql";
import type { ZipEntry } from "./zip";

// "Exportar meus dados": every table of the user's database as JSON, and the files attached to lançamentos.
// The market tables left in old databases are shared quotes, not the person's data: they stay out.

const LEFT_OUT = new Set(["market_cache", "market_rates", "sqlite_sequence"]);
const encoder = new TextEncoder();
const json = (value: unknown) => encoder.encode(JSON.stringify(value, null, 2));

/** Plain JSON values: blobs (only attachments have them) are left to their own files. */
const plain = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).filter(([, v]) => !(v instanceof ArrayBuffer || ArrayBuffer.isView(v))));

export async function* exportEntries(q: Q, now = new Date()): AsyncGenerator<ZipEntry> {
  const tables = (await q.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")).map((t) => t.name).filter((t) => !LEFT_OUT.has(t));
  const counts: Record<string, number> = {};
  for (const table of tables) {
    const quoted = `"${table.replace(/"/g, '""')}"`;
    const columns = (await q.all<{ name: string }>(`SELECT name FROM pragma_table_info(?)`, [table])).map((c) => c.name).filter((c) => !(table === "attachments" && c === "content"));
    const rows = await q.all<Record<string, unknown>>(`SELECT ${columns.map((c) => `"${c.replace(/"/g, '""')}"`).join(", ")} FROM ${quoted} ORDER BY rowid`);
    counts[table] = rows.length;
    yield { name: `dados/${table}.json`, data: json(rows.map(plain)), compress: true, date: now };
  }
  if (tables.includes("attachments")) {
    const ids = await q.all<{ id: number }>("SELECT id FROM attachments ORDER BY id");
    for (const { id } of ids) {
      // One at a time: an attachment can have up to 10 MB.
      const file = await q.get<{ id: number; transaction_id: number; name: string; mime: string; content: ArrayBuffer | Uint8Array }>("SELECT id, transaction_id, name, mime, content FROM attachments WHERE id = ?", [id]);
      if (!file) continue;
      const data = file.content instanceof Uint8Array ? file.content : new Uint8Array(file.content);
      yield { name: `anexos/${file.transaction_id}/${file.id}-${attachmentName(file.name, file.mime as AttachmentMime)}`, data, date: now };
    }
  }
  yield {
    name: "LEIA-ME.txt",
    data: encoder.encode(
      `Exportação dos seus dados do Plannu, gerada em ${now.toISOString()}.\n\n` +
        "dados/: cada tabela da sua conta em JSON (valores em centavos; despesas negativas).\n" +
        "anexos/: os arquivos anexados, numa pasta por lançamento (transaction_id).\n\n" +
        Object.entries(counts)
          .map(([t, n]) => `${t}: ${n}`)
          .join("\n") +
        "\n",
    ),
    compress: true,
    date: now,
  };
}
