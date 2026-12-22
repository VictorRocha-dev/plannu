"use client";

import { useState, type ReactNode } from "react";
import { InstitutionMark } from "@/components/finance/InstitutionMark";
import { InstitutionPicker } from "@/components/finance/InstitutionPicker";
import { popularBanks } from "@/components/finance/NewAccountFields";
import { CategoryMark } from "@/components/finance/CategoryMark";
import { BanknoteIcon, CreditCardIcon, PlusIcon, SparklesIcon, TrashIcon, WalletIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Chip } from "@/components/ui/Chip";
import { TextField } from "@/components/ui/Field";
import { IconButton } from "@/components/ui/IconButton";
import { MoneyField } from "@/components/ui/MoneyField";
import { Select } from "@/components/ui/Select";
import css from "@/components/wizard/wizard.module.css";
import { formatBRL } from "@/domain/money";
import { cx } from "@/lib/cx";
import { addTag, newAccount, newCard, newCategory, nameProblem, patch, takeOut, visible, type AccountItem, type CardItem, type Draft } from "./draft";
import { CATEGORY_GROUPS, OWN_GROUP, POPULAR_BANK_IDS, type MoneyKind } from "./presets";

type StepProps = { draft: Draft; onChange: (draft: Draft) => void };

const BANKS = popularBanks(POPULAR_BANK_IDS);
const DAYS = Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));

const tile = (active: boolean) =>
  cx(
    "flex h-full w-full flex-col items-center gap-1.5 rounded-xl border px-1 py-2.5 text-center text-[13px] leading-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
    active ? "border-accent font-semibold text-ink ring-3 ring-accent/10" : "border-line text-ink-muted hover:border-line-strong hover:text-ink",
  );

const itemClasses = "rounded-2xl border border-line bg-surface p-4";

function ItemError({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="mt-3 text-[14px] font-medium text-danger">
      {message}
    </p>
  ) : null;
}

function Lead({ children }: { children: ReactNode }) {
  return <p className="text-[16px] leading-relaxed text-ink-muted">{children}</p>;
}

// ---- welcome

const WHAT = [
  { icon: WalletIcon, title: "Suas contas", text: "E o saldo de cada uma hoje." },
  { icon: CreditCardIcon, title: "Seus cartões", text: "Com limite, fechamento e vencimento." },
  { icon: SparklesIcon, title: "Categorias e tags", text: "Já com sugestões prontas." },
];

export function WelcomeStep({ resuming }: { resuming: boolean }) {
  return (
    <>
      <Lead>{resuming ? "Que bom ver você de novo. Tudo o que você já fez está guardado, é só continuar de onde parou." : "São poucos passos, e você pode pular qualquer um. Dá para mudar tudo depois."}</Lead>
      <ol className="grid gap-3 sm:grid-cols-3">
        {WHAT.map(({ icon: Icon, title, text }, i) => (
          <li key={title} className={cx(css.item, "flex items-center gap-4 rounded-2xl bg-surface-muted p-4 sm:flex-col sm:items-start")} style={{ animationDelay: `${120 + i * 90}ms` }}>
            <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-text">
              <Icon variant="bold" className="size-6" />
            </span>
            <div className="min-w-0">
              <p className="text-[15px] leading-6 font-semibold text-ink">{title}</p>
              <p className="text-[14px] leading-5 text-ink-muted">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

// ---- accounts

export function AccountsStep({ draft, onChange }: StepProps) {
  const items = visible(draft.accounts);
  const set = (accounts: AccountItem[]) => onChange({ ...draft, accounts });
  const picked = (institution: string, kind: AccountItem["kind"] = "checking") => items.find((a) => a.kind === kind && a.institution === institution);
  const toggle = (institution: string, kind: AccountItem["kind"] = "checking") => {
    const found = picked(institution, kind);
    set(found ? takeOut(draft.accounts, found.key) : [...draft.accounts, newAccount(institution, kind)]);
  };
  const wallet = picked("carteira", "cash");
  return (
    <>
      <Lead>Escolha os bancos onde você tem conta. Se tiver mais de uma no mesmo banco, adicione outra abaixo.</Lead>
      <div role="group" aria-label="Bancos mais usados">
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {BANKS.map((bank) => (
            <li key={bank.id}>
              <button type="button" aria-pressed={Boolean(picked(bank.id))} onClick={() => toggle(bank.id)} className={tile(Boolean(picked(bank.id)))}>
                <InstitutionMark institution={bank.id} name={bank.name} size={40} />
                {bank.name}
              </button>
            </li>
          ))}
          <li>
            <button type="button" aria-pressed={Boolean(wallet)} onClick={() => toggle("carteira", "cash")} className={tile(Boolean(wallet))}>
              <span aria-hidden="true" className="grid size-10 place-items-center rounded-full bg-accent-soft text-accent-text">
                <BanknoteIcon className="size-5" />
              </span>
              Dinheiro na carteira
            </button>
          </li>
        </ul>
      </div>
      {items.length ? (
        <ul className="flex flex-col gap-3" aria-label="Suas contas">
          {items.map((account) => (
            <li key={account.key} className={cx(css.item, itemClasses)}>
              <div className="flex items-start gap-3">
                <div className="grid min-w-0 flex-1 gap-4 sm:grid-cols-[auto_1fr]">
                  <InstitutionPicker kind="account" name={account.name} value={{ institution: account.institution, color: account.color }} onChange={(mark) => set(patch(draft.accounts, account.key, mark))} />
                  <div className="flex min-w-0 flex-col gap-3">
                    <TextField label="Nome da conta" value={account.name} autoComplete="off" error={account.name ? nameProblem(account.name) : null} onChange={(e) => set(patch(draft.accounts, account.key, { name: e.target.value }))} />
                    {account.funded ? (
                      <p className="num text-[14px] text-ink-muted">Saldo hoje: <span className="font-semibold text-ink">{formatBRL(account.balance ?? 0)}</span></p>
                    ) : (
                      <MoneyField label="Saldo hoje" value={account.balance} onChange={(balance) => set(patch(draft.accounts, account.key, { balance }))} hint="Pode deixar em branco se começar do zero." />
                    )}
                  </div>
                </div>
                <IconButton label={`Remover ${account.name || "conta"}`} icon={TrashIcon} tone="danger" size="sm" onClick={() => set(takeOut(draft.accounts, account.key))} />
              </div>
              <ItemError message={account.error} />
            </li>
          ))}
        </ul>
      ) : null}
      <div>
        <Button variant="soft" icon={PlusIcon} onClick={() => set([...draft.accounts, newAccount(null)])}>
          Adicionar outra conta
        </Button>
      </div>
    </>
  );
}

// ---- cards

export function CardsStep({ draft, onChange }: StepProps) {
  const items = visible(draft.cards);
  const accounts = visible(draft.accounts).filter((a) => a.id);
  const options = accounts.map((a) => ({ value: a.key, label: a.name, leading: <InstitutionMark institution={a.institution} color={a.color} name={a.name} size={24} /> }));
  const set = (cards: CardItem[]) => onChange({ ...draft, cards });
  const payer = accounts[0]?.key ?? null;
  const picked = (id: string) => items.find((c) => c.institution === id);
  const toggle = (id: string) => {
    const found = picked(id);
    set(found ? takeOut(draft.cards, found.key) : [...draft.cards, newCard(id, payer)]);
  };
  return (
    <>
      <Lead>Escolha os cartões que você usa. Se não usa nenhum, é só pular este passo.</Lead>
      <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6" aria-label="Emissores mais usados">
        {BANKS.map((bank) => (
          <li key={bank.id}>
            <button type="button" aria-pressed={Boolean(picked(bank.id))} onClick={() => toggle(bank.id)} className={tile(Boolean(picked(bank.id)))}>
              <InstitutionMark institution={bank.id} name={bank.name} size={40} shape="square" />
              {bank.name}
            </button>
          </li>
        ))}
      </ul>
      {items.length ? (
        <ul className="flex flex-col gap-3" aria-label="Seus cartões">
          {items.map((card) => (
            <li key={card.key} className={cx(css.item, itemClasses)}>
              <div className="flex items-start gap-3">
                <div className="grid min-w-0 flex-1 gap-4 sm:grid-cols-[auto_1fr]">
                  <InstitutionPicker kind="card" name={card.name} value={{ institution: card.institution, color: card.color }} onChange={(mark) => set(patch(draft.cards, card.key, mark))} />
                  <div className="flex min-w-0 flex-col gap-3">
                    <TextField label="Nome do cartão" value={card.name} autoComplete="off" onChange={(e) => set(patch(draft.cards, card.key, { name: e.target.value }))} />
                    <MoneyField label="Limite" value={card.limit} onChange={(limit) => set(patch(draft.cards, card.key, { limit }))} />
                    <div className="grid grid-cols-2 gap-3">
                      <Select label="Fecha dia" placeholder="Escolha" options={DAYS} value={card.closing} onChange={(closing) => set(patch(draft.cards, card.key, { closing }))} />
                      <Select label="Vence dia" placeholder="Escolha" options={DAYS} value={card.due} onChange={(due) => set(patch(draft.cards, card.key, { due }))} />
                    </div>
                    {options.length ? <Select label="Conta que paga a fatura" options={options} value={card.accountKey ?? ""} onChange={(accountKey) => set(patch(draft.cards, card.key, { accountKey }))} /> : null}
                  </div>
                </div>
                <IconButton label={`Remover ${card.name || "cartão"}`} icon={TrashIcon} tone="danger" size="sm" onClick={() => set(takeOut(draft.cards, card.key))} />
              </div>
              <ItemError message={card.error} />
            </li>
          ))}
        </ul>
      ) : null}
      <div>
        <Button variant="soft" icon={PlusIcon} onClick={() => set([...draft.cards, newCard(null, payer)])}>
          Adicionar outro cartão
        </Button>
      </div>
    </>
  );
}

// ---- categories

function AddCategory({ onAdd }: { onAdd: (name: string, kind: MoneyKind) => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<MoneyKind>("expense");
  const add = () => {
    if (!name.trim()) return;
    onAdd(name, kind);
    setName("");
  };
  return (
    <div className="rounded-2xl bg-surface-muted p-4">
      <p className="text-[15px] font-semibold text-ink">Criar a sua</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <TextField
          label="Nome da categoria"
          value={name}
          maxLength={40}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              add();
            }
          }}
        />
        <Select
          label="Tipo"
          options={[
            { value: "expense", label: "Despesa" },
            { value: "income", label: "Receita" },
          ]}
          value={kind}
          onChange={(v) => setKind(v as MoneyKind)}
          className="sm:w-36"
        />
        <Button variant="secondary" icon={PlusIcon} disabled={!name.trim()} onClick={add}>
          Adicionar
        </Button>
      </div>
    </div>
  );
}

export function CategoriesStep({ draft, onChange }: StepProps) {
  const groups = [...CATEGORY_GROUPS, OWN_GROUP].map((group) => ({ group, items: draft.categories.filter((c) => c.group === group && !c.removed) })).filter((g) => g.items.length);
  const set = (categories: Draft["categories"]) => onChange({ ...draft, categories });
  return (
    <>
      <Lead>Marcamos as categorias que a maioria das pessoas usa. Desmarque as que não fazem sentido e renomeie como preferir.</Lead>
      {groups.map(({ group, items }) => (
        <section key={group} aria-labelledby={`group-${group}`}>
          <h3 id={`group-${group}`} className="mb-2 text-[15px] font-semibold text-ink">
            {group}
          </h3>
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {items.map((c) => (
              <li key={c.key} className="px-3.5 py-2.5">
                <div className="flex items-center gap-3">
                  <Checkbox aria-label={`Usar a categoria ${c.name || "sem nome"}`} checked={c.on} onChange={(e) => set(patch(draft.categories, c.key, { on: e.target.checked }))}>
                    <span className="sr-only">Usar</span>
                  </Checkbox>
                  <CategoryMark color={c.color} icon={c.icon} size={36} className={cx("transition-opacity", !c.on && "opacity-40")} />
                  <input
                    aria-label={`Nome da categoria ${c.name}`}
                    value={c.name}
                    maxLength={40}
                    disabled={!c.on}
                    onChange={(e) => set(patch(draft.categories, c.key, { name: e.target.value }))}
                    className="h-10 min-w-0 flex-1 rounded-lg bg-transparent px-2 text-[15px] font-medium text-ink outline-none hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-2 focus-visible:outline-focus disabled:text-ink-subtle"
                  />
                  {c.kind === "income" && group === OWN_GROUP ? <span className="text-[12.5px] font-semibold text-ink-muted">Receita</span> : null}
                </div>
                <ItemError message={c.error} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      <AddCategory onAdd={(name, kind) => set([...draft.categories, newCategory(name, kind)])} />
    </>
  );
}

// ---- tags

export function TagsStep({ draft, onChange }: StepProps) {
  const [name, setName] = useState("");
  const tags = draft.tags.filter((t) => !t.removed);
  const add = () => {
    onChange({ ...draft, tags: addTag(draft.tags, name) });
    setName("");
  };
  return (
    <>
      <Lead>Uma tag pode ser aplicada a qualquer lançamento, de qualquer categoria. Escolha as que fazem sentido para você ou crie as suas.</Lead>
      <ul className="flex flex-wrap gap-2" aria-label="Tags">
        {tags.map((t) => (
          <li key={t.key}>
            <Chip active={t.on} onClick={() => onChange({ ...draft, tags: patch(draft.tags, t.key, { on: !t.on }) })} className="h-10 px-3.5">
              {t.name}
            </Chip>
            <ItemError message={t.error} />
          </li>
        ))}
      </ul>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <TextField
          label="Nova tag"
          value={name}
          maxLength={30}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              if (name.trim()) add();
            }
          }}
        />
        <Button variant="secondary" icon={PlusIcon} disabled={!name.trim()} onClick={add}>
          Adicionar
        </Button>
      </div>
    </>
  );
}
