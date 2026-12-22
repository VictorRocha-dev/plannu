"use server";

import { headers } from "next/headers";
import { MAX_STATEMENT_BYTES } from "@/domain/import/statement";
import type { CsvMapping } from "@/domain/import/statement-csv";
import { guarded, readAction, writeAction } from "./action-guard";
import type { ActionResult } from "./actions";
import { getQ } from "./db";
import * as s from "./import/statements";
import { InputError, type Origin } from "./mutations";
import { allow, clientAddress, TOO_MANY } from "./rate-limit";
import { requireUser } from "./session";
import * as v from "./validation";

// Server actions of the statement import (OFX and CSV). Every one checks the user and answers { error } instead of throwing.

/** One more import for this user and address, or an InputError when they went over the limit. */
async function countImport() {
  const { userId } = await requireUser();
  if (!allow("import", [userId, clientAddress(await headers())])) throw new InputError(TOO_MANY);
}

/** Reads a file (form fields: `file`, `target` as "a12"/"c3", `mapping` as JSON for CSV) and answers its rows. Writes nothing. */
export async function previewStatementAction(form: FormData): Promise<ActionResult<s.StatementPreview>> {
  if (!(form instanceof FormData)) return { ok: false, error: "Envie um arquivo." };
  const file = form.get("file");
  const target = v.importTarget.safeParse(form.get("target"));
  if (!(file instanceof File)) return { ok: false, error: "Envie um arquivo." };
  if (!target.success) return { ok: false, error: "Escolha a conta ou o cartão." };
  if (file.size > MAX_STATEMENT_BYTES) return { ok: false, error: "O arquivo passa de 5 MB. Exporte um período menor." };
  const rawMapping = form.get("mapping");
  const mapping = typeof rawMapping === "string" && rawMapping ? v.csvMappingJson.safeParse(rawMapping) : null;
  return guarded(async () => {
    await countImport();
    const bytes = new Uint8Array(await file.arrayBuffer());
    return s.previewStatement(await getQ(), { bytes, file_name: file.name.slice(0, 300), target: target.data, mapping: mapping?.success ? (mapping.data as CsvMapping) : null });
  }, "Não foi possível ler o arquivo.");
}

export async function commitStatementAction(input: s.CommitInput): Promise<ActionResult<{ batch_id: number; count: number }>> {
  const target = v.importTarget.safeParse((input as { target?: unknown } | null)?.target);
  if (!input || typeof input !== "object" || !target.success) return { ok: false, error: "Escolha a conta ou o cartão." };
  return writeAction(async (q) => {
    await countImport();
    return s.commitStatement(q, v.check(v.statementCommit, input));
  }, "Não foi possível importar. Tente de novo.");
}

export async function undoStatementImportAction(batchId: number): Promise<ActionResult<number>> {
  return writeAction((q) => s.undoStatementBatch(q, v.check(v.id, batchId)), "Não foi possível importar. Tente de novo.");
}

/** Columns saved for CSV files of this account or card. */
export async function csvPresetAction(target: Origin): Promise<ActionResult<CsvMapping | null>> {
  const origin = v.importTarget.safeParse(target);
  if (!origin.success) return { ok: false, error: "Escolha a conta ou o cartão." };
  return readAction((q) => s.readCsvPreset(q, origin.data), "Não foi possível carregar as colunas salvas.");
}
