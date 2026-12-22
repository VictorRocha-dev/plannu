"use server";

import { headers } from "next/headers";
import { todayIso } from "@/domain/dates";
import { decodeFiles, ImportFormatError, type WireFile } from "@/domain/import/b3";
import type { ImportPlan } from "@/domain/import/b3-plan";
import { guarded, writeAction } from "./action-guard";
import type { ActionResult } from "./actions";
import { getQ } from "./db";
import { commitB3, previewB3, undoB3Batch, type ImportResult, type UndoResult } from "./import/b3";
import { provider } from "./market/provider";
import { InputError } from "./mutations";
import { allow, clientAddress, TOO_MANY } from "./rate-limit";
import { requireUser } from "./session";
import * as v from "./validation";

// Import of investments from the B3 files. The browser reads the spreadsheets and sends their rows in a compact form;
// everything is checked again here. Every action checks the user and answers { error } instead of throwing.

const SHOWN = [ImportFormatError];

async function countImport() {
  const { userId } = await requireUser();
  if (!allow("import", [userId, clientAddress(await headers())])) throw new InputError(TOO_MANY);
}

export async function previewInvestmentImportAction(files: WireFile[], accountId: number): Promise<ActionResult<ImportPlan>> {
  return guarded(async () => {
    await countImport();
    return previewB3(await getQ(), decodeFiles(v.check(v.wireFiles, files), todayIso()), v.check(v.id, accountId), provider);
  }, "Não foi possível ler os arquivos. Tente de novo.", SHOWN);
}

export async function commitInvestmentImportAction(files: WireFile[], accountId: number, selected: string[]): Promise<ActionResult<ImportResult>> {
  const today = todayIso();
  // No market call inside the write transaction: the preview already stored the list.
  return writeAction(
    async (q) => {
      await countImport();
      return commitB3(q, decodeFiles(v.check(v.wireFiles, files), today), v.check(v.id, accountId), v.check(v.selectedKeys, selected), today);
    },
    "Não foi possível importar. Nada foi salvo; tente de novo.",
    SHOWN,
  );
}

export async function undoInvestmentImportAction(batchId: number): Promise<ActionResult<UndoResult>> {
  return writeAction((q) => undoB3Batch(q, v.check(v.id, batchId)), "Não foi possível desfazer. Tente de novo.", SHOWN);
}
