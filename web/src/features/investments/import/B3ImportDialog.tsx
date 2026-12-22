"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState, useTransition, type DragEvent } from "react";
import { accountOption } from "@/components/finance/options";
import { CircleCheckIcon, FileTextIcon, FileDownIcon, TrashIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Select } from "@/components/ui/Select";
import { notify } from "@/components/ui/Toaster";
import { encodeFile, MAX_FILE_BYTES, MAX_FILES, MAX_ROWS, type FileLayout, type ParsedFile } from "@/domain/import/b3";
import { assetOutcome, type ImportPlan } from "@/domain/import/b3-plan";
import { cx } from "@/lib/cx";
import { playFeedback, primeFeedback } from "@/lib/feedback";
import { commitInvestmentImportAction, previewInvestmentImportAction, undoInvestmentImportAction } from "@/server/api/b3-import-actions";
import type { ImportResult } from "@/server/api/b3-import";
import type { Portfolio } from "@/server/api/investments";
import { maskedMoney } from "../text";
import { useHiddenValues } from "../useHiddenValues";
import { ImportPreview } from "./ImportPreview";
import { IMPORT_ACCEPT, readImportFile } from "./read-files";

type Step = "account" | "files" | "preview" | "done";

const LAYOUT_NAMES: Record<FileLayout, string> = { movement: "Movimentação", trade: "Negociação", position: "Posição", csv: "CSV" };
const FAILED = "Não foi possível falar com o servidor. Confira a conexão e tente de novo.";
const offline = () => ({ ok: false as const, error: FAILED });

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;

/** "Importar da B3": the account, the files, a preview to choose from, and the import as one batch that can be undone. */
export function B3ImportDialog({ portfolio, onClose }: { portfolio: Portfolio; onClose: () => void }) {
  const accounts = portfolio.accounts.filter((a) => !a.archived);
  const [step, setStep] = useState<Step>("account");
  const [accountId, setAccountId] = useState<string | null>(accounts[0]?.id ?? null);
  const [files, setFiles] = useState<ParsedFile[]>([]);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [reading, setReading] = useState(false);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const busy = useRef(false);
  const [hidden] = useHiddenValues();
  const router = useRouter();

  const account = accounts.find((a) => a.id === accountId) ?? null;
  const outcomes = useMemo(() => new Map((plan?.assets ?? []).map((a) => [a.key, assetOutcome(a, selected)])), [plan, selected]);
  const totals = useMemo(() => {
    const list = [...outcomes.values()];
    return {
      moves: list.reduce((n, o) => n + o.count, 0),
      assets: list.filter((o) => o.count > 0).length,
      dividends: list.reduce((n, o) => n + o.dividends_cents, 0),
      problems: list.reduce((n, o) => n + Object.keys(o.problems).length, 0),
    };
  }, [outcomes]);

  const act = (task: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    primeFeedback();
    start(async () => {
      setError(null);
      try {
        await task();
      } finally {
        busy.current = false;
      }
    });
  };

  const addFiles = async (picked: File[]) => {
    if (!picked.length) return;
    setReading(true);
    const errors: string[] = [];
    const read: ParsedFile[] = [];
    for (const file of picked.slice(0, Math.max(0, MAX_FILES - files.length))) {
      try {
        read.push(await readImportFile(file));
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `${file.name}: não foi possível ler.`);
      }
    }
    if (picked.length > MAX_FILES - files.length) errors.push(`Envie até ${MAX_FILES} arquivos por vez.`);
    const next = [...files, ...read.filter((r) => !files.some((f) => f.name === r.name))];
    const rows = next.reduce((n, f) => n + f.rows.length + f.positions.length, 0);
    if (rows > MAX_ROWS) {
      errors.push(`São mais de ${MAX_ROWS.toLocaleString("pt-BR")} linhas. Baixe um período menor.`);
    } else setFiles(next);
    setFileErrors(errors);
    setPlan(null);
    setReading(false);
  };

  const preview = () =>
    act(async () => {
      const r = await previewInvestmentImportAction(files.map(encodeFile), accountId!).catch(offline);
      if (!r.ok) return setError(r.error);
      setPlan(r.data);
      setSelected(new Set(r.data.selected));
      setStep("preview");
    });

  const commit = () =>
    act(async () => {
      const r = await commitInvestmentImportAction(files.map(encodeFile), accountId!, [...selected]).catch(offline);
      if (!r.ok) return setError(r.error);
      playFeedback("created");
      setResult(r.data);
      setStep("done");
    });

  const undo = () =>
    act(async () => {
      const r = await undoInvestmentImportAction(result!.batch_id).catch(offline);
      if (!r.ok) return setError(r.error);
      notify.success("Importação desfeita.");
      onClose();
    });

  const toggle = (keys: string[], on: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      for (const k of keys) {
        if (on) next.add(k);
        else next.delete(k);
      }
      return next;
    });

  const close = () => {
    if (!pending) onClose();
  };

  const footer = (() => {
    const back = (to: Step) => (
      <Button onClick={() => (setError(null), setStep(to))} disabled={pending} className="max-sm:flex-1">
        Voltar
      </Button>
    );
    switch (step) {
      case "account":
        return (
          <>
            <Button onClick={close} className="max-sm:flex-1">
              Cancelar
            </Button>
            <Button variant="primary" disabled={!account} onClick={() => setStep("files")} className="max-sm:flex-1">
              Continuar
            </Button>
          </>
        );
      case "files":
        return (
          <>
            {back("account")}
            <Button variant="primary" loading={pending} disabled={!files.length || reading} onClick={preview} className="max-sm:flex-1">
              Ver prévia
            </Button>
          </>
        );
      case "preview":
        return (
          <>
            {back("files")}
            <Button variant="primary" loading={pending} disabled={!totals.moves || totals.problems > 0} onClick={commit} className="num max-sm:flex-1">
              {totals.moves ? `Importar ${plural(totals.moves, "movimento", "movimentos")}` : "Importar"}
            </Button>
          </>
        );
      case "done":
        return (
          <>
            <Button variant="dangerOutline" loading={pending} onClick={undo} className="max-sm:flex-1">
              Desfazer importação
            </Button>
            <Button
              variant="primary"
              disabled={pending}
              onClick={() => {
                onClose();
                router.push("/investimentos/carteira");
              }}
              className="max-sm:flex-1"
            >
              Ver carteira
            </Button>
          </>
        );
    }
  })();

  const titles: Record<Step, string> = { account: "Importar da B3", files: "Escolha os arquivos", preview: "Confira antes de importar", done: "Importação concluída" };
  const descriptions: Record<Step, string | undefined> = {
    account: "Traga o histórico de compras, vendas e proventos da Área do Investidor. Nada é comprado ou vendido por aqui.",
    files: account ? `Tudo vai para ${account.name}.` : undefined,
    preview: plan ? summaryText(totals, hidden) : undefined,
    done: undefined,
  };

  return (
    <Dialog writes
      open
      onClose={close}
      size="lg"
      title={titles[step]}
      description={descriptions[step]}
      footer={
        <>
          {error ? (
            <p role="alert" className="w-full text-[14px] font-medium text-danger">
              {error}
            </p>
          ) : step === "preview" && totals.problems ? (
            <p role="status" className="w-full text-[13.5px] font-medium text-danger">
              {totals.problems === 1 ? "1 linha marcada não fecha." : `${totals.problems} linhas marcadas não fecham.`} Desmarque ou marque a compra que falta.
            </p>
          ) : null}
          {footer}
        </>
      }
    >
      {step === "account" ? (
        <AccountStep accounts={accounts} accountId={accountId} onChange={setAccountId} />
      ) : step === "files" ? (
        <FilesStep files={files} errors={fileErrors} reading={reading} onAdd={addFiles} onRemove={(name) => (setFiles((f) => f.filter((x) => x.name !== name)), setPlan(null))} />
      ) : step === "preview" && plan ? (
        <ImportPreview plan={plan} selected={selected} outcomes={outcomes} hidden={hidden} onToggle={toggle} />
      ) : result ? (
        <DoneStep result={result} accountName={account?.name ?? "sua conta"} hidden={hidden} />
      ) : null}
    </Dialog>
  );
}

function summaryText(t: { moves: number; assets: number; dividends: number }, hidden: boolean) {
  const parts = [`${plural(t.moves, "movimento marcado", "movimentos marcados")} em ${plural(t.assets, "ativo", "ativos")}`];
  if (t.dividends) parts.push(`${maskedMoney(t.dividends, hidden)} em proventos`);
  return `${parts.join(" · ")}. Os repetidos vêm desmarcados.`;
}

function AccountStep({ accounts, accountId, onChange }: { accounts: Portfolio["accounts"]; accountId: string | null; onChange: (id: string) => void }) {
  return (
    <div className="flex flex-col gap-5">
      {accounts.length > 1 ? (
        <Select label="Conta de investimentos" options={accounts.map((a) => accountOption(a))} value={accountId ? `a${accountId}` : ""} onChange={(v) => onChange(v.slice(1))} />
      ) : accounts.length ? (
        <p className="text-[14.5px] text-ink-muted">
          Os investimentos vão para <span className="font-semibold text-ink">{accounts[0].name}</span>.
        </p>
      ) : (
        <p className="rounded-xl bg-surface-muted px-3.5 py-2.5 text-[14px] text-ink-muted">Sua conta de investimentos está arquivada. Reative em Configurações, Contas, para importar.</p>
      )}
      <section className="rounded-2xl bg-surface-muted p-4 sm:p-5">
        <h3 className="text-[15px] font-semibold text-ink">Onde baixar os arquivos</h3>
        <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5 text-[14px] leading-6 text-ink-muted marker:font-semibold marker:text-ink">
          <li>
            Entre na Área do Investidor da B3 (<span className="font-medium text-ink">investidor.b3.com.br</span>).
          </li>
          <li>Vá em Extratos, Movimentação, filtre o período e toque em Baixar Excel.</li>
          <li>Se quiser o preço de cada compra, baixe também a Negociação.</li>
          <li>Opcional: a Posição, para conferir as quantidades no fim.</li>
        </ol>
        <p className="mt-3 text-[13.5px] leading-5 text-ink-subtle">A B3 tem dados desde 2019, separados por corretora. Também vale um CSV com data, ticker, tipo, quantidade, preço e total.</p>
      </section>
    </div>
  );
}

function FilesStep({ files, errors, reading, onAdd, onRemove }: { files: ParsedFile[]; errors: string[]; reading: boolean; onAdd: (files: File[]) => void; onRemove: (name: string) => void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const drag = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      onAdd([...e.dataTransfer.files]);
    },
  };
  return (
    <div className="flex flex-col gap-3" {...drag}>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={IMPORT_ACCEPT}
        onChange={(e) => {
          const picked = [...(e.target.files ?? [])];
          e.target.value = "";
          onAdd(picked);
        }}
      />
      <button
        type="button"
        aria-describedby={`${id}-hint`}
        aria-busy={reading || undefined}
        disabled={reading}
        onClick={() => input.current?.click()}
        className={cx(
          "flex min-h-28 w-full flex-col items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed px-4 py-5 text-[14.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60",
          dragging ? "border-accent bg-accent-soft text-accent-text" : "border-line-strong text-ink hover:bg-surface-muted",
        )}
      >
        <FileDownIcon aria-hidden="true" className="size-6 text-ink-muted" />
        {reading ? "Lendo os arquivos…" : "Escolher ou arrastar arquivos"}
      </button>
      <p id={`${id}-hint`} className="text-[13px] text-ink-muted">
        Excel (.xlsx) da B3 ou CSV, até {MAX_FILE_BYTES / 1024 / 1024} MB cada. Pode enviar a Movimentação, a Negociação e a Posição juntas.
      </p>
      {errors.length ? (
        <ul role="alert" className="flex flex-col gap-1 text-[13.5px] font-medium break-words text-danger">
          {errors.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      ) : null}
      {files.length ? (
        <ul className="divide-y divide-line rounded-2xl border border-line">
          {files.map((f) => {
            const rows = f.rows.length + f.positions.length;
            return (
              <li key={f.name} className="flex items-center gap-3 py-2 pr-2 pl-4">
                <FileTextIcon aria-hidden="true" className="size-5 shrink-0 text-ink-muted" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-medium text-ink">{f.name}</span>
                  <span className="num block text-[13px] text-ink-muted">
                    {LAYOUT_NAMES[f.layout]} · {plural(rows, "linha", "linhas")}
                    {f.skipped ? ` · ${plural(f.skipped, "ignorada", "ignoradas")}` : ""}
                  </span>
                </span>
                <Button size="sm" variant="ghost" icon={TrashIcon} aria-label={`Remover ${f.name}`} className="w-10 px-0" onClick={() => onRemove(f.name)} />
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function DoneStep({ result, accountName, hidden }: { result: ImportResult; accountName: string; hidden: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4 rounded-2xl bg-surface-muted p-5">
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-text">
          <CircleCheckIcon variant="bold" className="size-6" />
        </span>
        <div className="num min-w-0">
          <p className="text-[17px] leading-6 font-semibold text-ink">
            {plural(result.moves, "movimento importado", "movimentos importados")} em {plural(result.assets, "ativo", "ativos")}
          </p>
          <p className="mt-0.5 text-[14px] leading-5 text-ink-muted">
            {result.investments ? `${plural(result.investments, "investimento novo", "investimentos novos")} em ${accountName}` : `Tudo em ${accountName}`}
            {result.dividends_cents ? ` · ${maskedMoney(result.dividends_cents, hidden)} em proventos` : ""}
          </p>
        </div>
      </div>
      <p className="text-[14px] leading-6 text-ink-muted">
        As compras antigas entraram como já investidas, sem transferências nos lançamentos. Se algo não ficou certo, desfaça agora: tudo desta importação sai de uma vez.
      </p>
    </div>
  );
}
