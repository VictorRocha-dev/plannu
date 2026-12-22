"use server";

import { headers } from "next/headers";
import { MAX_STATEMENT_BYTES } from "@/domain/import/statement";
import type { CsvMapping } from "@/domain/import/statement-csv";
import type { ActionResult } from "../actions";
import { ApiError } from "../api-client";
import { allow, clientAddress, TOO_MANY } from "../rate-limit";
import { requireUser } from "../session";
import { apiRead, apiWrite } from "./action";
import * as s from "./statement-imports";
import type { Origin } from "./transactions";

// Server actions of the statement import (OFX and CSV) over the Spring API. Same names and answers as the ones in
// import-actions.ts, with string ids. Every one checks the user and answers { error } instead of throwing.

/** The account or card of an import, as "a<id>"/"c<id>" (forms) or as an object; null when it is neither. */
function targetOf(value: unknown): Origin | null {
  if (typeof value === "string") {
    const match = /^([ac])([0-9A-Za-z-]{1,64})$/.exec(value);
    return match ? { type: match[1] === "a" ? "account" : "card", id: match[2] } : null;
  }
  const origin = value as { type?: unknown; id?: unknown } | null;
  return origin && (origin.type === "account" || origin.type === "card") && typeof origin.id === "string" && origin.id ? { type: origin.type, id: origin.id } : null;
}

/** One more import for this user and address, or the "wait a little" message when they went over the limit. */
async function countImport() {
  const { userId } = await requireUser();
  // An ApiError below 500 is shown to the person as it is (see apiRead).
  if (!allow("import", [userId, clientAddress(await headers())])) throw new ApiError(429, "Muitas tentativas", TOO_MANY);
}

const NOT_SENT = "Envie um arquivo.";
const NO_TARGET = "Escolha a conta ou o cartão.";

/** Reads a file (form fields: `file`, `target` as "a<id>"/"c<id>", `mapping` as JSON for CSV) and answers its rows. Writes nothing. */
export async function previewStatementAction(form: FormData): Promise<ActionResult<s.StatementPreview>> {
  if (!(form instanceof FormData)) return { ok: false, error: NOT_SENT };
  const file = form.get("file");
  const target = targetOf(form.get("target"));
  if (!(file instanceof File)) return { ok: false, error: NOT_SENT };
  if (!target) return { ok: false, error: NO_TARGET };
  if (file.size > MAX_STATEMENT_BYTES) return { ok: false, error: "O arquivo passa de 5 MB. Exporte um período menor." };
  const rawMapping = form.get("mapping");
  let mapping: CsvMapping | null = null;
  try {
    mapping = typeof rawMapping === "string" && rawMapping ? (JSON.parse(rawMapping) as CsvMapping) : null;
  } catch {
    // Unreadable columns count as none: the API then asks for them.
  }
  return apiRead(async () => {
    await countImport();
    const bytes = new Uint8Array(await file.arrayBuffer());
    return s.previewStatement({ bytes, file_name: file.name.slice(0, 300), target, mapping });
  }, "Não foi possível ler o arquivo.");
}

export async function commitStatementAction(input: s.CommitInput): Promise<ActionResult<{ batch_id: string; count: number }>> {
  const target = targetOf((input as { target?: unknown } | null)?.target);
  if (!input || typeof input !== "object" || !target) return { ok: false, error: NO_TARGET };
  return apiWrite(async () => {
    await countImport();
    return s.commitStatement({ ...input, target });
  }, "Não foi possível importar. Tente de novo.");
}

export async function undoStatementImportAction(batchId: string): Promise<ActionResult<number>> {
  return apiWrite(() => s.undoStatementBatch(batchId), "Não foi possível importar. Tente de novo.");
}

/** Columns saved for CSV files of this account or card. */
export async function csvPresetAction(target: Origin): Promise<ActionResult<CsvMapping | null>> {
  const origin = targetOf(target);
  if (!origin) return { ok: false, error: NO_TARGET };
  return apiRead(() => s.readCsvPreset(origin), "Não foi possível carregar as colunas salvas.");
}
