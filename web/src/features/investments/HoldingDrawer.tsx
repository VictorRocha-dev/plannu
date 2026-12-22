import Link from "next/link";
import { useState, useTransition } from "react";
import { ChartLineIcon, EllipsisVerticalIcon, GiftIcon, PencilIcon, RefreshIcon, TrashIcon } from "@/components/icons";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { IconButton } from "@/components/ui/IconButton";
import { notify } from "@/components/ui/Toaster";
import { brDate, type IsoDate } from "@/domain/dates";
import { isQuoted } from "@/domain/investments";
import type { Account } from "@/domain/types";
import { ActionMenu, type MenuAction } from "@/features/transactions/ActionMenu";
import { deleteInvestmentAction, deleteInvestmentMoveAction } from "@/server/api/investments-actions";
import type { Holding, InvestmentMove, Portfolio } from "@/server/api/investments";
import type { QuotedClass } from "@/server/api/market-types";
import { AssetMark } from "./AssetMark";
import { assetPath, CLASS_INFO } from "./classes";
import { EditDialog } from "./EditDialog";
import { MoveDialog } from "./MoveDialog";
import { spareOf, type DialogKind } from "./moves";
import { PositionResult } from "./PositionResult";
import { PriceChart } from "./PriceChart";
import { holdingDetail, maskedMoney, maskedSigned, quantityText, sellVerb, valueNote, yieldText } from "./text";
import { useHiddenValues } from "./useHiddenValues";

type Props = { holding: Holding | null; portfolio: Portfolio; accounts: Account[]; today: IsoDate; onClose: () => void };

type Open = { type: "move"; kind: DialogKind } | { type: "edit" } | { type: "delete" } | { type: "deleteMove"; move: InvestmentMove };

/** One investment: what it is worth, how it got there and what can be done with it. */
export function HoldingDrawer({ holding, portfolio, accounts, today, onClose }: Props) {
  // The last one stays on screen while the drawer closes, and after it is deleted.
  const [shown, setShown] = useState(holding);
  if (holding && holding !== shown) setShown(holding);
  const [open, setOpen] = useState<Open | null>(null);
  const [pending, start] = useTransition();
  const [hidden] = useHiddenValues();
  const h = holding ?? shown;
  if (!h) return null;

  const quoted = isQuoted(h.class);
  const matured = h.terms?.maturity ? h.terms.maturity <= today : false;
  const note = h.closed ? null : valueNote(h, today);
  const sell = sellVerb(h.class);

  const remove = () =>
    start(async () => {
      const r = open?.type === "deleteMove" ? await deleteInvestmentMoveAction(open.move.id) : await deleteInvestmentAction(h.id);
      if (!r.ok) {
        setOpen(null);
        notify.error(r.error);
        return;
      }
      notify.success(open?.type === "deleteMove" ? "Movimento excluído." : "Investimento excluído.");
      if (open?.type === "delete") onClose();
      setOpen(null);
    });

  const more: MenuAction[] = [
    ...(h.class !== "fixed" && !h.closed ? [{ label: "Registrar proventos", icon: GiftIcon, onSelect: () => setOpen({ type: "move", kind: "dividend" }) }] : []),
    ...(!quoted && !h.closed ? [{ label: "Atualizar valor", icon: RefreshIcon, onSelect: () => setOpen({ type: "move", kind: "value" }) }] : []),
    { label: "Editar", icon: PencilIcon, onSelect: () => setOpen({ type: "edit" }) },
    { label: "Excluir investimento", icon: TrashIcon, danger: true, onSelect: () => setOpen({ type: "delete" }) },
  ];

  const figures: [string, string, string?][] = h.closed
    ? [
        ["Resultado das vendas", maskedSigned(h.realized_cents, hidden)],
        ...(h.dividends_cents ? [["Proventos recebidos", maskedMoney(h.dividends_cents, hidden)] as [string, string]] : []),
      ]
    : [
        ...(h.terms ? [["Como rende", yieldText(h.terms)] as [string, string]] : []),
        ...(h.dividends_cents ? [["Proventos recebidos", maskedMoney(h.dividends_cents, hidden)] as [string, string]] : []),
        ...(h.realized_cents ? [["Resultado das vendas", maskedSigned(h.realized_cents, hidden)] as [string, string]] : []),
      ];

  return (
    <>
      <Dialog
        open={holding !== null}
        onClose={onClose}
        variant="side"
        title={quoted ? (h.symbol ?? h.name) : h.name}
        description={[CLASS_INFO[h.class].title, quoted ? h.name : null, h.account_name].filter(Boolean).join(" · ")}
        footer={
          h.closed ? (
            <Button className="w-full" variant="primary" onClick={() => setOpen({ type: "move", kind: "buy" })}>
              Investir de novo
            </Button>
          ) : (
            <div className="flex w-full items-center gap-2">
              <Button className="flex-1" variant={matured ? "secondary" : "primary"} onClick={() => setOpen({ type: "move", kind: "buy" })}>
                Investir mais
              </Button>
              <Button className="flex-1" variant={matured ? "primary" : "secondary"} onClick={() => setOpen({ type: "move", kind: "sell" })}>
                {sell}
              </Button>
              <ActionMenu placement="bottom-end" actions={more} trigger={
                  <button type="button" aria-label="Mais ações" className={buttonClasses("secondary", "md", "w-11 shrink-0 px-0")}>
                    <EllipsisVerticalIcon aria-hidden="true" className="size-5 shrink-0" />
                  </button>
                } />
            </div>
          )
        }
      >
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-4">
            <AssetMark assetClass={h.class} symbol={h.symbol} name={h.name} size={48} />
            <div className="num min-w-0">
              <p className="text-[13.5px] text-ink-muted">{h.closed ? "Encerrado" : "Vale hoje"}</p>
              <p className="text-[28px] leading-9 font-semibold tracking-tight text-ink">{h.closed ? maskedSigned(h.realized_cents + h.dividends_cents, hidden) : maskedMoney(h.value_cents, hidden)}</p>
              {h.closed ? null : <p className="text-[13.5px] text-ink-muted">{holdingDetail(h)}</p>}
            </div>
          </div>
          {note ? <p className="-mt-3 rounded-xl bg-surface-muted px-3.5 py-2.5 text-[14px] text-ink-muted">{note}</p> : null}
          {h.closed ? null : <PositionResult holding={h} hidden={hidden} />}

          {figures.length ? <dl className="num divide-y divide-line rounded-2xl bg-surface-muted px-4">
            {figures.map(([label, value, detail]) => (
              <div key={label} className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="text-[14px] text-ink-muted">{label}</dt>
                <dd className="text-right">
                  <span className="block text-[15px] font-semibold text-ink">{value}</span>
                  {detail ? <span className="block text-[13px] text-ink-muted">{detail}</span> : null}
                </dd>
              </div>
            ))}
          </dl> : null}

          {quoted && h.symbol ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-[15px] font-semibold text-ink">Preço</h3>
                <Link href={assetPath(h.class as QuotedClass, h.symbol)} onClick={onClose} className="-mr-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13.5px] font-semibold text-accent-text hover:bg-surface-muted">
                  <ChartLineIcon aria-hidden="true" className="size-[18px]" />
                  Ver página do ativo
                </Link>
              </div>
              <PriceChart
                assetClass={h.class as QuotedClass}
                symbol={h.symbol}
                ranges={["1m", "6m", "1y", "5y"]}
                initialRange="6m"
                average={h.closed ? null : h.average_price}
                buys={h.moves.filter((m) => m.kind === "buy")}
              />
            </div>
          ) : null}

          <Moves holding={h} hidden={hidden} onDelete={(move) => setOpen({ type: "deleteMove", move })} />
        </div>
      </Dialog>

      {open?.type === "move" ? <MoveDialog kind={open.kind} holding={h} accounts={accounts} spare={h.account_id !== null ? spareOf(portfolio, h.account_id) : 0} today={today} onClose={() => setOpen(null)} /> : null}
      {open?.type === "edit" ? <EditDialog holding={h} onClose={() => setOpen(null)} /> : null}
      <Dialog writes
        open={open?.type === "delete" || open?.type === "deleteMove"}
        alert
        onClose={() => !pending && setOpen(null)}
        size="sm"
        tone="danger"
        icon={TrashIcon}
        title={open?.type === "deleteMove" ? "Excluir este movimento?" : `Excluir ${quoted ? (h.symbol ?? h.name) : h.name}?`}
        description={
          open?.type === "deleteMove"
            ? "Os lançamentos que ele criou também são excluídos, e as contas voltam ao que eram antes dele."
            : "Os movimentos e os lançamentos que eles criaram também são excluídos, e as contas voltam ao que eram antes."
        }
        footer={
          <>
            <Button onClick={() => setOpen(null)} disabled={pending}>
              Cancelar
            </Button>
            <Button variant="danger" loading={pending} onClick={remove}>
              Excluir
            </Button>
          </>
        }
      />
    </>
  );
}

const MOVE_NAMES: Record<InvestmentMove["kind"], string> = { buy: "Aplicação", sell: "Resgate", dividend: "Proventos", value: "Valor atualizado" };

/** Every move, newest first, each one with what it did to the money. */
function Moves({ holding: h, hidden, onDelete }: { holding: Holding; hidden: boolean; onDelete: (move: InvestmentMove) => void }) {
  const buys = h.moves.filter((m) => m.kind === "buy").length;
  return (
    <section aria-label="Movimentos">
      <h3 className="text-[15px] font-semibold text-ink">Movimentos</h3>
      <ul className="num mt-1 divide-y divide-line">
        {h.moves.map((m) => {
          const name = m.kind === "sell" && isQuoted(h.class) ? "Venda" : MOVE_NAMES[m.kind];
          const only = m.kind === "buy" && buys === 1;
          const detail = [m.quantity !== null ? quantityText(h.class, m.quantity, h.symbol) : null, m.other_account ? `${m.kind === "buy" ? "de" : "para"} ${m.other_account}` : null, m.gain_cents ? `resultado ${maskedSigned(m.gain_cents, hidden)}` : null]
            .filter(Boolean)
            .join(", ");
          return (
            <li key={m.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-[14.5px] font-medium text-ink">
                  {name} <span className="font-normal text-ink-muted">· {brDate(m.date)}</span>
                </p>
                {detail ? <p className="truncate text-[13px] text-ink-muted">{detail}</p> : null}
              </div>
              <span className="text-[14.5px] font-semibold whitespace-nowrap text-ink">{maskedMoney(m.amount_cents, hidden)}</span>
              {only ? (
                <span className="size-9 shrink-0 max-sm:size-10" />
              ) : (
                <IconButton size="sm" tone="danger" label={`Excluir ${name.toLowerCase()} de ${brDate(m.date)}`} icon={TrashIcon} onClick={() => onDelete(m)} />
              )}
            </li>
          );
        })}
      </ul>
      {buys === 1 ? <p className="mt-1 text-[13px] text-ink-muted">A primeira aplicação sai junto com o investimento.</p> : null}
    </section>
  );
}
