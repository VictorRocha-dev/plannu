import { FileDownIcon, SearchIcon, TrendingUpIcon } from "@/components/icons";
import { formatBRL } from "@/domain/money";
import { totalOf } from "./draft";
import type { Entry } from "../entry";

/** A secondary way in: the history of the B3, for who already invests through a broker. */
function ImportLink({ onImport }: { onImport?: () => void }) {
  if (!onImport) return null;
  return (
    <button
      type="button"
      onClick={onImport}
      className="inline-flex items-center gap-2 self-start rounded-lg text-[14.5px] font-semibold text-accent-text underline decoration-line-strong underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <FileDownIcon aria-hidden="true" className="size-5" />
      Já investe por corretora? Importar da B3
    </button>
  );
}

/** After the first steps: what is there now and what comes next. */
export function DoneScreen({ entries, accountName, onImport }: { entries: Entry[]; accountName: string; onImport?: () => void }) {
  if (!entries.length) {
    return (
      <>
        <p className="text-[16px] leading-relaxed text-ink-muted">{accountName} está pronta. Quando quiser, registre um investimento pelo botão Novo investimento.</p>
        <div className="flex items-center gap-4 rounded-2xl bg-surface-muted p-5">
          <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-text">
            <SearchIcon variant="bold" className="size-6" />
          </span>
          <p className="text-[15px] leading-6 text-ink">Em Buscar você vê o preço e o gráfico de qualquer ação, fundo ou moeda, e segue os seus favoritos.</p>
        </div>
        <ImportLink onImport={onImport} />
      </>
    );
  }
  return (
    <>
      <p className="text-[16px] leading-relaxed text-ink-muted">Os preços se atualizam sozinhos ao longo do dia, e a renda fixa rende a cada dia útil. É só voltar aqui para acompanhar.</p>
      <div className="num flex items-center gap-4 rounded-2xl bg-surface-muted p-5">
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-text">
          <TrendingUpIcon variant="bold" className="size-6" />
        </span>
        <div className="min-w-0">
          <p className="text-[20px] leading-7 font-semibold tracking-tight text-ink">{formatBRL(totalOf(entries))}</p>
          <p className="mt-0.5 text-[14.5px] leading-5 text-ink-muted">
            {entries.length === 1 ? "1 investimento" : `${entries.length} investimentos`} em {accountName}
          </p>
        </div>
      </div>
      <ImportLink onImport={onImport} />
    </>
  );
}
