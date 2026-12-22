"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { Origin } from "@/server/api/transactions";
import { StatementImportDialog } from "./StatementImportDialog";

/** "Importar extrato" of an account or card page: the dialog opens with it already chosen. */
export function ImportStatementButton({ target }: { target: Origin }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Importar extrato</Button>
      {open ? <StatementImportDialog target={target} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
