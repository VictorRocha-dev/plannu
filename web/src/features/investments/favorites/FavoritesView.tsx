"use client";

import Link from "next/link";
import { useId, useState, useTransition, type FormEvent } from "react";
import { Block } from "@/components/common/Card";
import { EllipsisVerticalIcon, FolderIcon, PencilIcon, PlusIcon, SearchIcon, StarIcon, TrashIcon } from "@/components/icons";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/Field";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { notify } from "@/components/ui/Toaster";
import { ActionMenu, type MenuAction } from "@/features/transactions/ActionMenu";
import { cx } from "@/lib/cx";
import { addFavoriteAction, deleteWatchFolderAction, removeFavoriteAction, saveWatchFolderAction, setFavoriteFoldersAction } from "@/server/api/watchlist-actions";
import type { MarketAsset, QuotedClass } from "@/server/api/market-types";
import type { Favorite, WatchFolder, Watchlist } from "@/server/api/watchlist";
import { AssetMark } from "../AssetMark";
import { assetPath, CLASS_INFO, QUOTED_CLASSES } from "../classes";
import { MarketList } from "../MarketList";
import { changeText, changeTone, formatPrice, momentDay, offline, realName } from "../text";
import { FolderPicker } from "./FolderPicker";

type Open = { type: "add" } | { type: "folder"; folder: WatchFolder | null } | { type: "deleteFolder"; folder: WatchFolder } | { type: "folders"; favorite: Favorite };

/** "Favoritos": papers and coins followed with or without investing, in folders of the person's own. */
export function FavoritesView({ watchlist }: { watchlist: Watchlist }) {
  const { folders, favorites } = watchlist;
  const [folderId, setFolderId] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const folder = folders.find((f) => f.id === folderId) ?? null;
  const shown = folder ? favorites.filter((f) => f.folder_ids.includes(folder.id)) : favorites;
  const count = (id: string) => favorites.filter((f) => f.folder_ids.includes(id)).length;

  return (
    <Block
      title="Favoritos"
      actions={
        <Button variant="soft" size="sm" icon={PlusIcon} onClick={() => setOpen({ type: "add" })}>
          Adicionar favorito
        </Button>
      }
    >
      <div className="-mt-1 flex flex-wrap items-center gap-2" role="group" aria-label="Pastas">
        <FolderChip active={folder === null} label="Todos" count={favorites.length} onClick={() => setFolderId(null)} />
        {folders.map((f) => (
          <FolderChip key={f.id} active={folderId === f.id} label={f.name} count={count(f.id)} onClick={() => setFolderId(f.id)} />
        ))}
        <button type="button" onClick={() => setOpen({ type: "folder", folder: null })} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-line-strong px-3.5 text-[14px] font-medium text-ink-muted hover:text-ink max-sm:h-10">
          <PlusIcon aria-hidden="true" className="size-4" />
          Nova pasta
        </button>
        {folder ? (
          <ActionMenu
            placement="bottom-start"
            actions={[
              { label: "Renomear pasta", icon: PencilIcon, onSelect: () => setOpen({ type: "folder", folder }) },
              { label: "Excluir pasta", icon: TrashIcon, danger: true, onSelect: () => setOpen({ type: "deleteFolder", folder }) },
            ]}
            trigger={
              <button type="button" aria-label={`Opções da pasta ${folder.name}`} className="grid size-9 place-items-center rounded-full text-ink-muted hover:bg-surface-muted hover:text-ink max-sm:size-10">
                <EllipsisVerticalIcon aria-hidden="true" className="size-5" />
              </button>
            }
          />
        ) : null}
      </div>

      {shown.length ? (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {shown.map((f) => (
            <FavoriteRow key={f.id} favorite={f} hasFolders={folders.length > 0} onFolders={() => setOpen({ type: "folders", favorite: f })} />
          ))}
        </ul>
      ) : (
        <div className="mt-4 flex flex-col items-center rounded-2xl bg-surface-muted px-4 py-10 text-center">
          <StarIcon aria-hidden="true" className="size-7 text-ink-subtle" />
          <p className="mt-2 text-[15.5px] font-semibold text-ink">{folder ? `Nada em ${folder.name} ainda` : "Nenhum favorito ainda"}</p>
          <p className="mt-1 max-w-sm text-[14px] text-balance text-ink-muted">
            {folder ? "Adicione um favorito aqui, ou escolha as pastas de um favorito pelo menu dele." : "Siga ações, fundos imobiliários ou moedas que você quer acompanhar, mesmo sem investir."}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button variant="primary" icon={PlusIcon} onClick={() => setOpen({ type: "add" })}>
              Adicionar favorito
            </Button>
            <Link href="/investimentos/buscar" className={buttonClasses("secondary", "md")}>
              <SearchIcon aria-hidden="true" className="size-5" />
              Explorar o mercado
            </Link>
          </div>
        </div>
      )}

      {open?.type === "add" ? <AddFavoriteDialog favorites={favorites} folder={folder} onClose={() => setOpen(null)} /> : null}
      {open?.type === "folder" ? <FolderDialog folder={open.folder} onClose={() => setOpen(null)} onSaved={(id) => setFolderId(id)} /> : null}
      {open?.type === "deleteFolder" ? (
        <DeleteFolder
          folder={open.folder}
          onClose={() => setOpen(null)}
          onDeleted={() => {
            setFolderId(null);
            setOpen(null);
          }}
        />
      ) : null}
      {open?.type === "folders" ? <FolderPicker favoriteId={open.favorite.id} name={open.favorite.symbol} folders={folders} selected={open.favorite.folder_ids} onClose={() => setOpen(null)} /> : null}
    </Block>
  );
}

function FolderChip({ active, label, count, onClick }: { active: boolean; label: string; count: number; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cx(
        "inline-flex h-9 max-w-full items-center gap-2 rounded-full border px-3.5 text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus max-sm:h-10",
        active ? "border-accent bg-accent-soft text-accent-text" : "border-line text-ink hover:border-line-strong",
      )}
    >
      {label !== "Todos" ? <FolderIcon aria-hidden="true" className="size-4 shrink-0" /> : null}
      <span className="truncate">{label}</span>
      <span className="num text-[12.5px] text-ink-muted">{count}</span>
    </button>
  );
}

function FavoriteRow({ favorite: f, hasFolders, onFolders }: { favorite: Favorite; hasFolders: boolean; onFolders: () => void }) {
  const [pending, start] = useTransition();
  const quote = f.quote;
  const change = quote?.previous ? quote.price / quote.previous - 1 : null;
  const remove = () =>
    start(async () => {
      const r = await removeFavoriteAction(f.id).catch(offline);
      if (!r.ok) return void notify.error(r.error);
      notify.success(`${f.symbol} saiu dos favoritos.`);
    });
  const actions: MenuAction[] = [
    ...(hasFolders ? [{ label: "Escolher pastas", icon: FolderIcon, onSelect: onFolders }] : []),
    { label: "Tirar dos favoritos", icon: TrashIcon, danger: true, onSelect: remove },
  ];
  return (
    <li className={cx("flex items-center gap-1", pending && "opacity-50")}>
      <Link href={assetPath(f.class, f.symbol)} className="-ml-2 flex min-h-[64px] min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-muted focus-visible:-outline-offset-2">
        <AssetMark assetClass={f.class} symbol={f.symbol} name={f.name} size={40} />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] leading-6 font-semibold text-ink">{f.symbol}</span>
          <span className="block truncate text-[13.5px] leading-5 text-ink-muted">
            {[realName(f), CLASS_INFO[f.class].short].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="num shrink-0 text-right">
          {quote ? (
            <>
              <span className="block text-[14.5px] leading-6 font-medium text-ink">{formatPrice(quote.price)}</span>
              <span className={cx("block text-[13px] leading-5", f.stale ? "text-ink-subtle" : changeTone(change))}>{f.stale ? `Preço de ${momentDay(quote.at)}` : change !== null ? changeText(change) : ""}</span>
            </>
          ) : (
            <span className="text-[13px] text-ink-subtle">Sem preço agora</span>
          )}
        </span>
      </Link>
      <ActionMenu
        actions={actions}
        trigger={
          <button type="button" aria-label={`Opções de ${f.symbol}`} className="-mr-2 grid size-10 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink">
            <EllipsisVerticalIcon aria-hidden="true" className="size-5" />
          </button>
        }
      />
    </li>
  );
}

/** Picks from the market lists, as many as wanted; in a folder, they go into it too. */
function AddFavoriteDialog({ favorites, folder, onClose }: { favorites: Favorite[]; folder: WatchFolder | null; onClose: () => void }) {
  const [assetClass, setAssetClass] = useState<QuotedClass>("stock");
  const [pending, start] = useTransition();
  const [added, setAdded] = useState<string[]>([]);
  const known = new Set([...favorites.map((f) => `${f.class}:${f.symbol}`), ...added]);

  const pick = (asset: MarketAsset) => {
    const key = `${asset.class}:${asset.symbol}`;
    if (pending || known.has(key)) return;
    start(async () => {
      const r = await addFavoriteAction({ class: asset.class, symbol: asset.symbol, name: asset.name }).catch(offline);
      if (!r.ok) return void notify.error(r.error);
      if (folder) {
        const before = favorites.find((f) => f.id === r.data)?.folder_ids ?? [];
        const placed = await setFavoriteFoldersAction(r.data, [...new Set([...before, folder.id])]).catch(offline);
        if (!placed.ok) notify.error(placed.error);
      }
      setAdded((a) => [...a, key]);
      notify.success(`${asset.symbol} está nos favoritos${folder ? `, em ${folder.name}` : ""}.`);
    });
  };

  return (
    <Dialog writes
      open
      onClose={onClose}
      size="lg"
      title={folder ? `Adicionar favorito em ${folder.name}` : "Adicionar favorito"}
      description="Toque nos que você quer acompanhar. Pode escolher vários."
      footer={
        <Button variant="primary" className="max-sm:w-full" onClick={onClose}>
          Pronto
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <SegmentedControl label="Tipo de investimento" value={assetClass} onChange={setAssetClass} className="max-sm:w-full" options={QUOTED_CLASSES.map((c) => ({ value: c, label: CLASS_INFO[c].short }))} />
        <MarketList
          key={assetClass}
          assetClass={assetClass}
          onPick={pick}
          maxHeight="min(24rem, 50dvh)"
          tag={(asset) =>
            known.has(`${asset.class}:${asset.symbol}`) ? (
              <>
                <StarIcon variant="bold" aria-hidden="true" className="size-4 text-highlight" />
                <span className="sr-only">Já é favorito</span>
              </>
            ) : null
          }
        />
      </div>
    </Dialog>
  );
}

function FolderDialog({ folder, onClose, onSaved }: { folder: WatchFolder | null; onClose: () => void; onSaved: (id: string) => void }) {
  const [name, setName] = useState(folder?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const formId = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending || !name.trim()) return;
    start(async () => {
      const r = await saveWatchFolderAction(name, folder?.id).catch(offline);
      if (!r.ok) return setError(r.error);
      onSaved(r.data);
      onClose();
    });
  };
  return (
    <Dialog writes
      open
      onClose={() => !pending && onClose()}
      size="sm"
      title={folder ? "Renomear pasta" : "Nova pasta"}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} variant="primary" loading={pending} disabled={!name.trim()}>
            {folder ? "Salvar" : "Criar pasta"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit}>
        <TextField label="Nome da pasta" placeholder="Ex.: Dividendos, Para estudar" value={name} maxLength={60} autoFocus autoComplete="off" onChange={(e) => setName(e.target.value)} error={error} />
      </form>
    </Dialog>
  );
}

function DeleteFolder({ folder, onClose, onDeleted }: { folder: WatchFolder; onClose: () => void; onDeleted: () => void }) {
  const [pending, start] = useTransition();
  const remove = () =>
    start(async () => {
      const r = await deleteWatchFolderAction(folder.id).catch(offline);
      if (!r.ok) return void notify.error(r.error);
      notify.success("Pasta excluída.");
      onDeleted();
    });
  return (
    <Dialog writes
      open
      alert
      onClose={() => !pending && onClose()}
      size="sm"
      tone="danger"
      icon={TrashIcon}
      title={`Excluir a pasta ${folder.name}?`}
      description="Os favoritos dela continuam em Todos."
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button variant="danger" loading={pending} onClick={remove}>
            Excluir
          </Button>
        </>
      }
    />
  );
}
