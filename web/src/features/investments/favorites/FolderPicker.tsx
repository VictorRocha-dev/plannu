import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { CheckMark } from "@/components/ui/Marks";
import { notify } from "@/components/ui/Toaster";
import { setFavoriteFoldersAction } from "@/server/api/watchlist-actions";
import type { WatchFolder } from "@/server/api/watchlist";
import { offline } from "../text";

type Props = { favoriteId: string; name: string; folders: WatchFolder[]; selected: string[]; onClose: () => void };

/** The folders a favorite is in: any number of them, or none ("Todos" always has it). */
export function FolderPicker({ favoriteId, name, folders, selected, onClose }: Props) {
  const [chosen, setChosen] = useState<string[]>(selected);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const save = () =>
    start(async () => {
      const r = await setFavoriteFoldersAction(favoriteId, chosen).catch(offline);
      if (!r.ok) return setError(r.error);
      notify.success("Pastas atualizadas.");
      onClose();
    });
  return (
    <Dialog writes
      open
      onClose={() => !pending && onClose()}
      size="sm"
      title={`Pastas de ${name}`}
      description="Ele continua em Todos, com ou sem pasta."
      footer={
        <>
          {error ? (
            <p role="alert" className="w-full text-[14px] font-medium text-danger">
              {error}
            </p>
          ) : null}
          <Button onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button variant="primary" loading={pending} onClick={save}>
            Salvar
          </Button>
        </>
      }
    >
      <fieldset>
        <legend className="sr-only">Pastas</legend>
        <ul className="divide-y divide-line">
          {folders.map((f) => (
            <li key={f.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-1 py-2 has-focus-visible:outline-2 has-focus-visible:outline-focus">
                <input type="checkbox" className="sr-only" checked={chosen.includes(f.id)} onChange={() => toggle(f.id)} />
                <CheckMark checked={chosen.includes(f.id)} />
                <span className="text-[15px] text-ink">{f.name}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
    </Dialog>
  );
}
