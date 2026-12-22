import { useEffect, useState } from "react";
import type { YelScene } from "@/components/brand/YelActor";
import type { IsoDate } from "@/domain/dates";
import type { MoveKind } from "@/domain/reserve";
import type { Account } from "@/domain/types";
import type { Reserve } from "@/server/api/reserve";
import { MoveDialog } from "./MoveDialog";

/**
 * Guardar and Resgatar, for the page and the dashboard. `shown` keeps the numbers from before while the dialog is open, so
 * the screen behind it moves only when it closes.
 */
export function useReserveMove(reserve: Reserve, accounts: Account[], today: IsoDate) {
  const [move, setMove] = useState<{ kind: MoveKind; before: Reserve } | null>(null);
  /** Milestone celebrated inside the dialog. */
  const [seen, setSeen] = useState(0);

  const close = (celebrated?: number) => {
    setMove(null);
    if (celebrated) setSeen(celebrated);
  };

  return {
    shown: move?.before ?? reserve,
    seen,
    open: (kind: MoveKind) => setMove({ kind, before: reserve }),
    dialog: move ? <MoveDialog kind={move.kind} reserve={reserve} accounts={accounts} today={today} onClose={close} /> : null,
  };
}

const REACTION_MS = 2200;

/** What Yel does for a moment after the amount changes; null the rest of the time. */
export function useYelReaction(current: number): YelScene | null {
  const [last, setLast] = useState(current);
  const [scene, setScene] = useState<YelScene | null>(null);
  if (current !== last) {
    setLast(current);
    setScene(current > last ? "save" : "care");
  }
  useEffect(() => {
    if (!scene) return;
    const timer = setTimeout(() => setScene(null), REACTION_MS);
    return () => clearTimeout(timer);
  }, [scene, last]);
  return scene;
}
