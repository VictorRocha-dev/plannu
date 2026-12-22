"use client";

import { useId, useState } from "react";
import { ChevronDownIcon, CircleAlertIcon, CircleCheckIcon, InfoIcon } from "@/components/icons";
import { CheckMark } from "@/components/ui/Marks";
import { brDate } from "@/domain/dates";
import { assetWarnings, type AssetOutcome, type ImportPlan, type PlannedAsset, type PlannedMove, type PlannedNote } from "@/domain/import/b3-plan";
import { isQuoted } from "@/domain/investments";
import { cx } from "@/lib/cx";
import { AssetMark } from "../AssetMark";
import { CLASS_INFO } from "../classes";
import { formatPrice, formatQuantity, maskedMoney, quantityText } from "../text";

type Props = {
  plan: ImportPlan;
  selected: ReadonlySet<string>;
  outcomes: Map<string, AssetOutcome>;
  hidden: boolean;
  onToggle: (keys: string[], on: boolean) => void;
};

/** Step 3: what the files bring, by asset, each one open to its rows. Duplicates come unchecked. */
export function ImportPreview({ plan, selected, outcomes, hidden, onToggle }: Props) {
  return (
    <div className="flex flex-col gap-4">
      {plan.warnings.length ? <Notice items={plan.warnings} /> : null}
      {plan.assets.length ? (
        <ul className="flex flex-col gap-2">
          {plan.assets.map((asset) => (
            <AssetItem key={asset.key} asset={asset} outcome={outcomes.get(asset.key)!} selected={selected} hidden={hidden} onToggle={onToggle} />
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl bg-surface-muted px-4 py-6 text-center text-[14.5px] text-ink-muted">Nenhum investimento encontrado nos arquivos.</p>
      )}
      {plan.others.length ? <Others notes={plan.others} /> : null}
    </div>
  );
}

function Notice({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-col gap-1.5 rounded-2xl bg-signal-soft px-4 py-3 text-[13.5px] leading-5 text-signal-text">
      {items.map((w) => (
        <li key={w} className="flex gap-2">
          <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{w}</span>
        </li>
      ))}
    </ul>
  );
}

function AssetItem({ asset, outcome, selected, hidden, onToggle }: { asset: PlannedAsset; outcome: AssetOutcome; selected: ReadonlySet<string>; hidden: boolean; onToggle: Props["onToggle"] }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const quoted = isQuoted(asset.class);
  const keys = asset.moves.map((m) => m.key);
  const on = keys.filter((k) => selected.has(k)).length;
  const problems = Object.keys(outcome.problems).length;
  const warnings = assetWarnings(asset);
  const all = on > 0 && on === keys.length;
  const title = quoted ? (asset.symbol ?? asset.name) : asset.name;
  const result =
    quoted && outcome.quantity > 0
      ? `${quantityText(asset.class, outcome.quantity, asset.symbol)}${outcome.average_price !== null ? ` · PM ${hidden ? "R$ •••••" : formatPrice(outcome.average_price)}` : ""}`
      : !outcome.count && asset.investment_id === null
        ? "Nada para importar"
        : quoted
          ? "Nada em carteira depois"
        : `${maskedMoney(outcome.cost_cents, hidden)} investidos`;
  const b3 = asset.b3_quantity;
  const matches = b3 !== null && Math.abs(b3 - outcome.quantity) < 1e-6;
  const badges =
    b3 !== null || problems || warnings.length ? (
      <>
        {b3 !== null ? (
          <span className={cx("inline-flex items-center gap-1 text-[12.5px] font-medium whitespace-nowrap", matches ? "text-ink-muted" : "text-signal-text")}>
            {matches ? <CircleCheckIcon aria-hidden="true" className="size-4" /> : <CircleAlertIcon aria-hidden="true" className="size-4" />}
            {matches ? "Confere com a B3" : `B3: ${formatQuantity(b3)}`}
          </span>
        ) : null}
        {problems || warnings.length ? (
          <span className={cx("inline-flex items-center gap-1 text-[12.5px] font-medium whitespace-nowrap", problems ? "text-danger" : "text-signal-text")}>
            <CircleAlertIcon aria-hidden="true" className="size-4" />
            {problems ? (problems === 1 ? "1 linha não fecha" : `${problems} linhas não fecham`) : warnings.length === 1 ? "1 aviso" : `${warnings.length} avisos`}
          </span>
        ) : null}
      </>
    ) : null;

  return (
    <li className={cx("rounded-2xl border", problems ? "border-danger/40" : "border-line")}>
      <div className="flex items-center gap-2 px-2 py-2 sm:px-3">
        {keys.length ? (
          <label className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-surface-muted has-focus-visible:outline-2 has-focus-visible:outline-focus">
            <input
              type="checkbox"
              className="sr-only"
              checked={all}
              ref={(el) => {
                if (el) el.indeterminate = on > 0 && !all;
              }}
              aria-label={`Importar ${title}`}
              onChange={() => onToggle(all ? keys : keys.filter((k) => !asset.moves.find((m) => m.key === k)!.duplicate), !all)}
            />
            <CheckMark checked={on > 0} className={cx(on > 0 && !all && "opacity-60")} />
          </label>
        ) : (
          <span className="size-10 shrink-0" />
        )}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-1 py-1 text-left focus-visible:outline-2 focus-visible:outline-focus"
        >
          <AssetMark assetClass={asset.class} symbol={asset.symbol} name={asset.name} size={36} />
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-baseline gap-2">
              <span className="truncate text-[15px] leading-6 font-semibold text-ink">{title}</span>
              <span className="shrink-0 text-[12.5px] text-ink-muted">{CLASS_INFO[asset.class].short}</span>
              {asset.investment_id === null ? <span className="shrink-0 rounded-full bg-accent-soft px-2 text-[12px] leading-5 font-semibold text-accent-text">Novo</span> : null}
            </span>
            <span className="num block truncate text-[13.5px] leading-5 text-ink-muted">{result}</span>
            <span className="num block truncate text-[13px] leading-5 text-ink-subtle">
              {outcome.count === 1 ? "1 movimento" : `${outcome.count} movimentos`}
              {outcome.dividends_cents ? ` · ${maskedMoney(outcome.dividends_cents, hidden)} em proventos` : ""}
            </span>
            {badges ? <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 sm:hidden">{badges}</span> : null}
          </span>
          {/* Beside the text on wider screens; under it on phones, where the name needs the room. */}
          {badges ? <span className="flex shrink-0 flex-col items-end gap-1 max-sm:hidden">{badges}</span> : null}
          <ChevronDownIcon aria-hidden="true" className={cx("size-5 shrink-0 text-ink-subtle transition-transform", open && "rotate-180")} />
        </button>
      </div>
      {open ? (
        <div id={panelId} className="border-t border-line px-2 pt-2 pb-3 sm:px-3">
          {asset.note ? <p className="mx-2 mb-2 text-[13px] text-ink-muted">{asset.note}</p> : null}
          {warnings.length ? (
            <div className="mx-1 mb-2">
              <Notice items={warnings} />
            </div>
          ) : null}
          <ul className="divide-y divide-line">
            {asset.moves.map((m) => (
              <MoveItem key={m.key} move={m} asset={asset} outcome={outcome} checked={selected.has(m.key)} hidden={hidden} onToggle={(on) => onToggle([m.key], on)} />
            ))}
            {asset.notes.map((n) => (
              <NoteItem key={`${n.file}:${n.line}`} note={n} />
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}

function moveDetail(m: PlannedMove, asset: PlannedAsset, outcome: AssetOutcome, hidden: boolean) {
  if (m.kind === "adjust") {
    const factor = outcome.factors[m.key];
    const sign = (m.quantity ?? 0) > 0 ? "+" : "-";
    return `${sign}${formatQuantity(Math.abs(m.quantity ?? 0))}${factor ? ` · quantidades anteriores × ${formatQuantity(Math.round(factor * 10000) / 10000)}` : ""}`;
  }
  const money = maskedMoney(m.amount_cents, hidden);
  if (m.kind === "dividend" || !isQuoted(asset.class) || m.quantity === null) return money;
  const saved = outcome.order.find((o) => o.key === m.key)?.quantity;
  const quantity = saved != null && Math.abs(saved - m.quantity) > 1e-9 ? `${formatQuantity(m.quantity)} → ${formatQuantity(saved)}` : formatQuantity(m.quantity);
  const price = hidden || m.price === null ? null : formatPrice(m.price);
  return price ? `${quantity} × ${price} · ${money}` : `${quantity} · ${money}`;
}

function MoveItem({ move: m, asset, outcome, checked, hidden, onToggle }: { move: PlannedMove; asset: PlannedAsset; outcome: AssetOutcome; checked: boolean; hidden: boolean; onToggle: (on: boolean) => void }) {
  const problem = checked ? outcome.problems[m.key] : null;
  const reason = problem ?? (checked ? null : (m.duplicate ?? asset.blocked[m.key] ?? null));
  return (
    <li>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2.5 hover:bg-surface-muted has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-focus">
        <input type="checkbox" className="sr-only" checked={checked} onChange={() => onToggle(!checked)} />
        <CheckMark checked={checked} className="mt-0.5" />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-[14px] font-medium text-ink">
              <span className="num">{brDate(m.date)}</span> · {m.label}
            </span>
            <span className="num text-[13.5px] text-ink-muted">{moveDetail(m, asset, outcome, hidden)}</span>
          </span>
          {reason ? <span className={cx("mt-0.5 block text-[13px] leading-5", problem ? "font-medium text-danger" : "text-ink-subtle")}>{reason}</span> : null}
        </span>
      </label>
    </li>
  );
}

function NoteItem({ note }: { note: PlannedNote }) {
  return (
    <li className="flex items-start gap-3 px-2 py-2.5">
      <InfoIcon aria-hidden="true" className={cx("mt-0.5 size-[18px] shrink-0", note.warn ? "text-signal-text" : "text-ink-subtle")} />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] text-ink-muted">
          <span className="num">{brDate(note.date)}</span> · {note.label}
        </span>
        <span className="block text-[13px] leading-5 text-ink-subtle">{note.text}</span>
      </span>
    </li>
  );
}

function Others({ notes }: { notes: PlannedNote[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <section className="rounded-2xl bg-surface-muted px-4 py-3">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-3 text-left text-[14px] font-medium text-ink">
        {notes.length === 1 ? "1 linha não importada" : `${notes.length} linhas não importadas`}
        <ChevronDownIcon aria-hidden="true" className={cx("size-5 shrink-0 text-ink-subtle transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <ul id={id} className="mt-2 flex flex-col gap-1 text-[13px] text-ink-muted">
          {notes.slice(0, 200).map((n) => (
            <li key={`${n.file}:${n.line}`}>
              <span className="num">{brDate(n.date)}</span> · {n.label} · {n.text}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
