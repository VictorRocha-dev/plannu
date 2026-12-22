"use server";

import { headers } from "next/headers";
import type { WireFile } from "@/domain/import/b3";
import type { ImportPlan } from "@/domain/import/b3-plan";
import type { ActionResult } from "../actions";
import { ApiError } from "../api-client";
import { allow, clientAddress, TOO_MANY } from "../rate-limit";
import { requireUser } from "../session";
import { apiRead, apiWrite } from "./action";
import { commitB3, previewB3, undoB3Batch, type ImportResult, type UndoResult } from "./b3-import";
import type { WithApiIds } from "./types";

// Import of investments from the B3 files over the Spring API. The browser reads the spreadsheets and sends their rows in a
// compact form; the API checks everything again. Same names and answers as investment-import-actions.ts, with string ids.

async function countImport() {
  const { userId } = await requireUser();
  if (!allow("import", [userId, clientAddress(await headers())])) throw new ApiError(429, "Muitas tentativas", TOO_MANY);
}

export async function previewInvestmentImportAction(files: WireFile[], accountId: string): Promise<ActionResult<WithApiIds<ImportPlan>>> {
  return apiRead(async () => {
    await countImport();
    return previewB3(files, accountId);
  }, "Não foi possível ler os arquivos. Tente de novo.");
}

export async function commitInvestmentImportAction(files: WireFile[], accountId: string, selected: string[]): Promise<ActionResult<ImportResult>> {
  return apiWrite(async () => {
    await countImport();
    return commitB3(files, accountId, selected);
  }, "Não foi possível importar. Nada foi salvo; tente de novo.");
}

export async function undoInvestmentImportAction(batchId: string): Promise<ActionResult<UndoResult>> {
  return apiWrite(() => undoB3Batch(batchId), "Não foi possível desfazer. Tente de novo.");
}
