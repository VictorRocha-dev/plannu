"use client";

import { MessageTextIcon, PaperclipIcon, RepeatIcon, TagIcon } from "@/components/icons";
import { CategoryMark } from "@/components/finance/CategoryMark";
import { useLookup } from "@/components/finance/RefsContext";
import { Tooltip } from "@/components/ui/Tooltip";
import type { Transaction } from "@/domain/types";
import { plural } from "@/lib/text";

/** Bubble of a lançamento: its category, or the glyph of its kind when it has none. */
export function TransactionMark({ transaction: t, size = 28 }: { transaction: Transaction; size?: number }) {
  const category = useLookup().category(t.category_id);
  if (t.reserve_kind) return <CategoryMark color="f06424" icon="piggy" size={size} />;
  if (t.investment_kind) return <CategoryMark color="5468dc" icon="investments" size={size} />;
  if (t.type === "transfer") return <CategoryMark color="129e3f" icon="transfer" size={size} />;
  if (t.type === "invoice_payment") return <CategoryMark color="64748b" icon="card" size={size} />;
  return <CategoryMark color={category?.color} icon={category?.icon ?? (t.type === "adjustment" ? "adjust" : "other")} size={size} />;
}

/** Small status icons: fixed repeat, note, attachments and tags. */
export function TransactionBadges({ transaction: t }: { transaction: Transaction }) {
  const refs = useLookup();
  const tags = (t.tag_ids?.split(",") ?? []).map((id) => refs.tag(Number(id))?.name).filter(Boolean).join(", ");
  const badges = [
    t.series_kind === "fixed" ? { label: "Lançamento fixo", hint: "Lançamento fixo", BadgeIcon: RepeatIcon } : null,
    t.notes ? { label: "Com observação", hint: t.notes.length > 80 ? `${t.notes.slice(0, 80)}…` : t.notes, BadgeIcon: MessageTextIcon } : null,
    t.attachment_count ? { label: plural(t.attachment_count, "anexo", "anexos"), hint: plural(t.attachment_count, "anexo", "anexos"), BadgeIcon: PaperclipIcon } : null,
    tags ? { label: `Tags: ${tags}`, hint: tags, BadgeIcon: TagIcon } : null,
  ].filter((b) => b !== null);
  return badges.map(({ label, hint, BadgeIcon }) => (
    <Tooltip key={label} content={hint}>
      <span role="img" aria-label={label} className="text-ink-subtle">
        <BadgeIcon aria-hidden="true" className="size-[18px]" />
      </span>
    </Tooltip>
  ));
}
