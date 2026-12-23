"use client";

import { ArrowLeftRightIcon, CheckIcon, MessageTextIcon, PaperclipIcon, RepeatIcon, SquarePlusIcon, TagIcon, TrashIcon, XIcon, type IconType } from "@/components/icons";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Combobox } from "@/components/ui/Combobox";
import Link from "next/link";
import { detailLinkClasses } from "@/components/common/Registry";
import { DateField } from "@/components/ui/DateField";
import { Dialog } from "@/components/ui/Dialog";
import { TextAreaField, TextField } from "@/components/ui/Field";
import { MoneyField } from "@/components/ui/MoneyField";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { Switch } from "@/components/ui/Switch";
import { notify } from "@/components/ui/Toaster";
import { Tooltip } from "@/components/ui/Tooltip";
import { placeOfRow, type BudgetPlace } from "@/domain/budget";
import { addMonths, monthLabel, todayIso } from "@/domain/dates";
import { invoiceMonthFor } from "@/domain/invoice";
import type { Account, Transaction } from "@/domain/types";
import { cx } from "@/lib/cx";
import { createTransactionAction, deleteTransactionAction, updateTransactionAction } from "@/server/api/transactions-actions";
import { deleteAttachmentsAction, listAttachmentsAction } from "@/server/api/attachments-actions";
import type { Scope, TransactionInput } from "@/server/api/transactions";
import type { AttachmentItem } from "./attachments/AttachmentList";
import { AttachmentsField } from "./attachments/AttachmentsField";
import { savedItem, uploadFiles } from "./attachments/files";
import { accountOption, categoryOptions, originOptions, placeOptions } from "./options";
import { useLookup } from "./RefsContext";
import { canHavePlace, placeFromValue, placeInForm, placeValue } from "./transaction-form/budget-place";
import { NO_REPEAT, RepeatSection } from "./transaction-form/RepeatSection";
import { tagInput } from "./transaction-form/tag-values";
import { TagsField } from "./transaction-form/TagsField";

export type Kind = "expense" | "income" | "transfer";

/** What a new lançamento starts with: the card (default: the first account), the accounts of a transfer or the part of the budget. */
export type Prefill = { cardId?: string; fromAccountId?: string; toAccountId?: string; place?: BudgetPlace };

type Props = { open: boolean; onClose: () => void; kind: Kind; prefill?: Prefill; transaction?: Transaction | null };

type Section = "repeat" | "notes" | "attachments" | "tags";

const SECTIONS: { key: Section; label: string; Icon: IconType }[] = [
  { key: "repeat", label: "Repetir", Icon: RepeatIcon },
  { key: "notes", label: "Observação", Icon: MessageTextIcon },
  { key: "attachments", label: "Anexo", Icon: PaperclipIcon },
  { key: "tags", label: "Tags", Icon: TagIcon },
];
const REPEAT_TITLES: Record<Kind, string> = { expense: "Repetir despesas", income: "Repetir receitas", transfer: "Repetir transferências" };

const SCOPES = [
  ["one", "Somente este"],
  ["future", "Este e os próximos"],
  ["all", "Todos (incluindo anteriores)"],
] as const;

/** Description a transfer starts with. */
const TRANSFER_NAME = "Transferência";

/** In a list with accounts only, the "Conta" line says nothing. */
const plainAccount = (account: Account) => ({ ...accountOption(account), description: undefined });

function kindOf(t: Transaction): Kind {
  if (t.type === "transfer") return "transfer";
  return t.amount_cents > 0 ? "income" : "expense";
}

/** The "Novo lançamento" dialog: Despesa / Receita / Transferência, with repeat, notes, attachments and tags behind the buttons below the fields. */
export function TransactionDialog({ open, onClose, kind: initialKind, prefill, transaction }: Props) {
  return open ? <TransactionForm key={transaction?.id ?? initialKind} onClose={onClose} initialKind={initialKind} prefill={prefill} transaction={transaction ?? null} /> : null;
}

function TransactionForm({ onClose, initialKind, prefill = {}, transaction }: { onClose: () => void; initialKind: Kind; prefill?: Prefill; transaction: Transaction | null }) {
  const refs = useLookup();
  const router = useRouter();
  const descriptionRef = useRef<HTMLInputElement>(null);
  const editing = Boolean(transaction);
  const [kind, setKind] = useState<Kind>(transaction ? kindOf(transaction) : initialKind);
  const [description, setDescription] = useState(transaction?.description ?? (initialKind === "transfer" ? TRANSFER_NAME : ""));
  const [amount, setAmount] = useState<number | null>(transaction ? Math.abs(transaction.amount_cents) : null);
  const [date, setDate] = useState(transaction?.date ?? todayIso());
  const [paid, setPaid] = useState(transaction ? Boolean(transaction.paid) : true);
  const defaultAccount = refs.accounts[0];
  const firstAccount = initialKind === "transfer" ? prefill.fromAccountId : defaultAccount?.id;
  const firstDestination = transaction ? transaction.to_account_id : prefill.toAccountId;
  const [origin, setOrigin] = useState(transaction ? (transaction.card_id ? `c${transaction.card_id}` : `a${transaction.account_id}`) : prefill.cardId ? `c${prefill.cardId}` : firstAccount ? `a${firstAccount}` : "");
  const [toAccount, setToAccount] = useState(firstDestination ? `a${firstDestination}` : "");
  const [category, setCategory] = useState(transaction?.category_id ? String(transaction.category_id) : "");
  /** Undefined until the user picks one. */
  const [picked, setPicked] = useState<BudgetPlace | undefined>(transaction ? placeOfRow(transaction) : prefill.place);
  const [notes, setNotes] = useState(transaction?.notes ?? "");
  const [tags, setTags] = useState<string[]>(transaction?.tag_ids ? transaction.tag_ids.split(",") : []);
  const [invoice, setInvoice] = useState(transaction?.invoice_month ?? "");
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [removedAttachments, setRemovedAttachments] = useState<string[]>([]);
  const [repeat, setRepeat] = useState(NO_REPEAT);
  // Open sections, the last opened first: it shows right under the buttons.
  const [sections, setSections] = useState<Section[]>(() => {
    const filled: [Section, unknown][] = [["notes", transaction?.notes], ["attachments", transaction?.attachment_count], ["tags", transaction?.tag_ids]];
    return filled.filter(([, value]) => value).map(([key]) => key);
  });
  /** The section the user just opened gets the focus; the ones that start open do not. */
  const [focusSection, setFocusSection] = useState<Section | null>(null);
  /** Set when the lançamento was created but a file failed: the next save only sends the files again. */
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [scopeAsk, setScopeAsk] = useState<null | "save" | "delete">(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const editingId = transaction?.id;
  const mayHaveAttachments = transaction !== null && transaction.attachment_count !== 0;
  useEffect(() => {
    if (!editingId || !mayHaveAttachments) return;
    let alive = true;
    void listAttachmentsAction(editingId).then((r) => {
      if (!alive) return;
      if (!r.ok) return setError(r.error);
      if (!r.data.length) return;
      setAttachments((pending) => [...r.data.map(savedItem), ...pending]);
      setSections((open) => (open.includes("attachments") ? open : [...open, "attachments"]));
    });
    return () => {
      alive = false;
    };
  }, [editingId, mayHaveAttachments]);

  const openedRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (focusSection) openedRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [focusSection]);

  const isCard = origin.startsWith("c");
  const cardId = isCard ? origin.slice(1) : null;
  const card = refs.card(cardId);
  const computedInvoice = card ? invoiceMonthFor(date || todayIso(), { closingDay: card.closing_day, dueDay: card.due_day }) : null;
  const invoiceValue = invoice || computedInvoice || "";
  const invoiceOptions = computedInvoice ? [-1, 0, 1, 2].map((d) => addMonths(computedInvoice, d)).map((m) => ({ value: m, label: `Fatura de ${monthLabel(m)}` })) : [];
  const budget = kind === "expense" && (!transaction || canHavePlace(transaction)) ? refs.budget : null;
  const place = budget ? placeInForm(picked, category, refs.lastPlaces, budget) : null;
  const series = transaction?.series_id;
  const paidLabel = kind === "income" ? "Lançamento recebido" : "Lançamento pago";
  const title = editing ? "Editar lançamento" : "Novo lançamento";

  function input(): TransactionInput | null {
    if (!amount) {
      setError("Informe o valor.");
      return null;
    }
    if (!origin) {
      setError(kind === "transfer" ? "Escolha a conta de origem." : "Escolha a conta ou o cartão.");
      return null;
    }
    if (kind === "transfer" && !toAccount && !editing) {
      setError("Escolha a conta de destino.");
      return null;
    }
    return {
      kind,
      description: description.trim() || (kind === "transfer" ? TRANSFER_NAME : ""),
      amount_cents: amount,
      date,
      paid: isCard ? true : paid,
      origin: { type: isCard ? "card" : "account", id: origin.slice(1) },
      to_account_id: kind === "transfer" && toAccount ? toAccount.slice(1) : null,
      category_id: kind === "transfer" ? null : category || null,
      budget: budget ? place : undefined,
      notes: notes || null,
      ...tagInput(tags),
      invoice_month: isCard && invoice ? invoice : undefined,
      repeat:
        repeat.mode === "none"
          ? { mode: "none" }
          : repeat.mode === "fixed"
            ? { mode: "fixed", periodicity: repeat.periodicity }
            : { mode: "installment", count: repeat.count, periodicity: repeat.periodicity, value: repeat.value },
    };
  }

  /** Creates or updates the lançamento. Answers its id (the first one of a series), or null after showing the error. */
  async function persist(data: TransactionInput, scope: Scope): Promise<string | null> {
    if (createdId !== null) return createdId;
    const result = transaction
      ? await updateTransactionAction(
          transaction.id,
          {
            description: data.description,
            amount_cents: data.amount_cents,
            date: data.date,
            paid: data.paid,
            origin: data.origin,
            to_account_id: data.to_account_id,
            category_id: data.category_id,
            budget: data.budget,
            notes: data.notes,
            tag_ids: data.tag_ids,
            new_tags: data.new_tags,
            invoice_month: data.invoice_month,
          },
          scope,
        )
      : await createTransactionAction(data);
    if (!result.ok) {
      setError(result.error);
      setScopeAsk(null);
      return null;
    }
    return transaction ? transaction.id : (result.data as string[])[0];
  }

  /** Applies the removals and sends the new files. Answers what went wrong, keeping the unsent files in the form. */
  async function saveAttachments(id: string): Promise<string[]> {
    const pending = attachments.filter((a) => "file" in a);
    if (!pending.length && !removedAttachments.length) return [];
    const errors: string[] = [];
    if (removedAttachments.length) {
      const removal = await deleteAttachmentsAction(id, removedAttachments);
      if (removal.ok) setRemovedAttachments([]);
      else errors.push(removal.error);
    }
    const upload = await uploadFiles(id, pending);
    errors.push(...upload.errors);
    router.refresh();
    if (errors.length) {
      const saved = await listAttachmentsAction(id);
      if (saved.ok) setAttachments([...saved.data.map(savedItem), ...pending.filter((a) => !upload.saved.includes(a.key))]);
    }
    return errors;
  }

  function save(again: boolean, scope: Scope = "one") {
    setError(null);
    const data = input();
    if (!data) return;
    start(async () => {
      const id = await persist(data, scope);
      if (id === null) return;
      const failed = await saveAttachments(id);
      if (failed.length) {
        if (!transaction) setCreatedId(id);
        setScopeAsk(null);
        setError(`O lançamento foi salvo, mas houve um problema com os anexos. ${failed.join(" ")}`);
        return;
      }
      notify.success(editing ? "Lançamento atualizado." : "Lançamento criado.");
      if (!again) return onClose();
      setDescription(kind === "transfer" ? TRANSFER_NAME : "");
      setAmount(null);
      setPicked(prefill.place);
      setNotes("");
      setTags([]);
      setInvoice("");
      setAttachments([]);
      setRepeat(NO_REPEAT);
      setSections([]);
      setCreatedId(null);
      descriptionRef.current?.focus();
    });
  }

  function remove(scope: Scope) {
    if (!transaction) return;
    start(async () => {
      const result = await deleteTransactionAction(transaction.id, scope);
      if (!result.ok) return setError(result.error);
      notify.success("Lançamento excluído.");
      onClose();
    });
  }

  function toggleSection(key: Section) {
    const opening = !sections.includes(key);
    setSections(opening ? [key, ...sections] : sections.filter((s) => s !== key));
    setFocusSection(opening ? key : null);
    // A hidden repetition would still create the installments.
    if (key === "repeat" && !opening) setRepeat(NO_REPEAT);
  }

  const filled: Record<Section, boolean> = { repeat: repeat.mode !== "none", notes: Boolean(notes.trim()), attachments: attachments.length > 0, tags: tags.length > 0 };
  const sectionContent: Record<Section, { title: string; body: ReactNode }> = {
    repeat: { title: REPEAT_TITLES[kind], body: <RepeatSection repeat={repeat} onChange={setRepeat} amount={amount ?? 0} /> },
    notes: {
      title: "Observação",
      body: <TextAreaField label="Observação" hideLabel value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Adicione uma observação..." rows={3} autoFocus={focusSection === "notes"} />,
    },
    attachments: {
      title: "Anexos",
      body: (
        <AttachmentsField
          items={attachments}
          onAdd={(added) => setAttachments((items) => [...items, ...added])}
          onRemove={(item) => {
            setAttachments((items) => items.filter((i) => i.key !== item.key));
            if ("id" in item) setRemovedAttachments((ids) => [...ids, item.id]);
          }}
        />
      ),
    },
    tags: { title: "Tags", body: <TagsField tags={refs.tags} value={tags} onChange={setTags} autoFocus={focusSection === "tags"} /> },
  };
  // After a failed upload only the files can change: the rest is already saved.
  const locked = createdId !== null;
  // A move of an investment made it: its amount, date, accounts and status follow the move and change in Investimentos.
  const invested = Boolean(transaction?.investment_kind);

  return (
    <Dialog writes
      open
      onClose={onClose}
      title={title}
      size="sm"
      initialFocus={editing ? undefined : descriptionRef}
      footer={
        <div className="-mx-6 -mb-1 flex w-[calc(100%+3rem)] flex-wrap items-center justify-between gap-x-3 gap-y-3 border-t border-line px-6 pt-4">
          {/* Beside the save button, so it is seen even when the form is scrolled. */}
          {error ? (
            <p role="alert" className="w-full rounded-lg bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium break-words text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex w-full items-center justify-center gap-7">
            {invested ? (
              <span aria-hidden="true" className="size-11" />
            ) : transaction ? (
              <FooterButton label="Excluir" icon={TrashIcon} danger disabled={pending} onClick={() => setScopeAsk("delete")} />
            ) : (
              <FooterButton label="Cancelar" icon={TrashIcon} disabled={pending} onClick={onClose} />
            )}
            <Tooltip content="Salvar">
              <button
                type="button"
                aria-label="Salvar"
                aria-busy={pending || undefined}
                disabled={pending}
                onClick={() => (transaction && series ? setScopeAsk("save") : save(false))}
                className="grid size-16 place-items-center rounded-full bg-accent text-white transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-wait"
              >
                {pending && !scopeAsk ? <Spinner /> : <CheckIcon aria-hidden="true" className="size-9 [&_*]:[stroke-width:2]" />}
              </button>
            </Tooltip>
            {transaction ? (
              <FooterButton label="Cancelar" icon={XIcon} disabled={pending} onClick={onClose} />
            ) : (
              <FooterButton label="Salvar e criar outra" icon={SquarePlusIcon} disabled={pending} onClick={() => save(true)} />
            )}
          </div>
        </div>
      }
    >
      <div className="flex flex-col">
        {invested ? (
          <p className="mb-4 rounded-xl bg-surface-muted px-3.5 py-3 text-[14px] leading-5 text-ink-muted">
            Este lançamento é de um investimento. Valor, data e contas mudam em{" "}
            <Link href="/investimentos" className={detailLinkClasses} onClick={onClose}>
              Investimentos
            </Link>
            .
          </p>
        ) : null}
        <fieldset disabled={locked} className={cx("flex min-w-0 flex-col gap-4", locked && "opacity-60")}>
          {editing ? null : (
            <SegmentedControl
              label="Tipo de lançamento"
              fullWidth
              value={kind}
              onChange={(k) => {
                if (k === kind) return;
                setKind(k);
                setCategory("");
                setPicked(undefined);
                if (k === "transfer") {
                  // Transfers start without accounts and with their name filled in, and are always done.
                  setOrigin("");
                  setPaid(true);
                  if (!description.trim()) setDescription(TRANSFER_NAME);
                } else if (kind === "transfer") {
                  setToAccount("");
                  if (defaultAccount) setOrigin(`a${defaultAccount.id}`);
                  if (description === TRANSFER_NAME) setDescription("");
                }
              }}
              options={[
                { value: "expense", label: "Despesa" },
                { value: "income", label: "Receita" },
                { value: "transfer", label: "Transferência" },
              ]}
            />
          )}
          {kind === "transfer" ? (
            <>
              <Combobox label="Saiu da conta" options={refs.accounts.map(plainAccount)} value={origin} onChange={setOrigin} placeholder="Buscar conta" disabled={invested} />
              <Combobox label="Entrou na conta" options={refs.accounts.map(plainAccount)} value={toAccount} onChange={setToAccount} placeholder="Buscar conta" disabled={invested} />
            </>
          ) : null}
          <TextField ref={descriptionRef} className="[&_input]:h-11" label="Descrição" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Adicione uma descrição para o lançamento" />
          <div className="grid grid-cols-2 gap-3">
            <MoneyField label="Valor" value={amount} onChange={setAmount} disabled={invested} />
            <DateField label="Data" value={date} onChange={(d) => setDate(d)} disabled={invested} />
          </div>
          {isCard || kind === "transfer" || invested ? null : <Switch size="sm" labelSide="end" className="w-fit" checked={paid} onChange={setPaid} label={paidLabel} />}

          {kind === "transfer" ? null : (
            <div className="grid grid-cols-2 gap-3">
              <Combobox
                label="Conta/Cartão"
                options={originOptions(refs.accounts, refs.cards)}
                value={origin}
                onChange={(v) => {
                  setOrigin(v);
                  setInvoice("");
                }}
                placeholder="Buscar conta"
                disabled={invested}
              />
              <Combobox align="end" label="Categoria" options={categoryOptions(refs.categories, kind)} value={category} onChange={setCategory} clearable placeholder="Buscar categoria" />
            </div>
          )}

          {budget ? (
            <Combobox
              label="Orçamento"
              options={placeOptions(budget.parts, place !== null)}
              value={placeValue(place)}
              onChange={(v) => setPicked(placeFromValue(v))}
              clearable
              placeholder="Escolher parte (opcional)"
            />
          ) : null}

          {isCard && kind !== "transfer" ? <Select label="Fatura" options={invoiceOptions} value={invoiceValue} onChange={setInvoice} hint={card ? `Fecha dia ${card.closing_day}, vence dia ${card.due_day}.` : undefined} /> : null}
        </fieldset>

        <div className={cx("grid grid-cols-4 gap-2 pt-5", sections.length > 0 && "pb-5")}>
          {SECTIONS.map(({ key, label, Icon: SectionIcon }) => {
            const open = sections.includes(key);
            return (
              <button
                key={key}
                type="button"
                aria-label={key === "repeat" && editing ? "Repetir (só na criação)" : !open && filled[key] ? `${label} (preenchido)` : undefined}
                aria-expanded={open}
                disabled={(key === "repeat" && editing) || (locked && key !== "attachments")}
                onClick={() => toggleSection(key)}
                className={cx(
                  "relative flex min-w-0 flex-col items-center gap-1.5 rounded-xl py-3 text-[13px] font-medium transition-colors disabled:opacity-40",
                  open ? "bg-accent-soft text-accent-text" : "bg-surface-muted text-ink-muted hover:text-ink",
                )}
              >
                <SectionIcon aria-hidden="true" className="size-[22px]" />
                {label}
                {!open && filled[key] ? <span aria-hidden="true" className="absolute top-2 right-2 size-2 rounded-full bg-highlight" /> : null}
              </button>
            );
          })}
        </div>

        {sections.map((key) => (
          <section key={key} aria-label={sectionContent[key].title} ref={key === focusSection ? openedRef : undefined} className="border-t border-line py-5 first-of-type:border-t-0 first-of-type:pt-0 last-of-type:pb-0">
            <fieldset disabled={locked && key !== "attachments"} className="min-w-0">
              <h3 className="mb-3 text-[15px] font-semibold text-ink">{sectionContent[key].title}</h3>
              {sectionContent[key].body}
            </fieldset>
          </section>
        ))}

        {transaction?.installment_total ? (
          <p className="mt-3 flex items-center gap-2 text-[13px] text-ink-muted">
            <ArrowLeftRightIcon aria-hidden="true" className="size-[18px]" />
            Parcela {transaction.installment_number} de {transaction.installment_total}
          </p>
        ) : transaction?.series_kind === "fixed" ? (
          <p className="mt-3 flex items-center gap-2 text-[13px] text-ink-muted">
            <RepeatIcon aria-hidden="true" className="size-[18px]" />
            Lançamento fixo
          </p>
        ) : null}
      </div>

      <Dialog writes
        open={scopeAsk !== null}
        onClose={() => setScopeAsk(null)}
        size="sm"
        title={scopeAsk === "save" ? "Salvar lançamento repetido" : "Excluir lançamento"}
        description={series ? "Este lançamento faz parte de uma repetição. O que você quer alterar?" : "O lançamento e os anexos dele serão excluídos. Isso não pode ser desfeito."}
      >
        <div className="flex flex-col gap-2">
          {(series ? SCOPES : ([["one", "Excluir lançamento"]] as const)).map(([scope, label]) => (
            <Button key={scope} variant={scopeAsk === "delete" ? (scope === "one" ? "danger" : "dangerOutline") : scope === "one" ? "primary" : "secondary"} className="w-full" loading={pending} onClick={() => (scopeAsk === "delete" ? remove(scope) : save(false, scope))}>
              {label}
            </Button>
          ))}
        </div>
      </Dialog>
    </Dialog>
  );
}

/** Round side action of the footer, beside the big save button. */
function FooterButton({ label, icon: Glyph, danger = false, disabled, onClick }: { label: string; icon: IconType; danger?: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <Tooltip content={label}>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={onClick}
        className={cx(
          "grid size-11 place-items-center rounded-full bg-surface-muted text-ink-muted transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-50",
          danger ? "hover:bg-danger-soft hover:text-danger" : "hover:bg-line hover:text-ink",
        )}
      >
        <Glyph aria-hidden="true" className="size-[22px]" />
      </button>
    </Tooltip>
  );
}
