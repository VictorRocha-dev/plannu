"use client";

import { useId, useState } from "react";
import { CreditCardIcon } from "@/components/icons";
import { TextField } from "@/components/ui/Field";
import { cx } from "@/lib/cx";
import { BRAND_LABEL, brandOf, formatExpiry, formatNumber, shapeOf, validateCard, type CardFields } from "../card";

/**
 * The card as typed. The values live only in this component's state while the person fills them in; the parent reads them once
 * to send in one request and then calls `wipe`. They are never put in a URL, storage, log or analytics event, and the inputs
 * carry the standard autocomplete tokens so the browser can fill them.
 */
export function CardForm({ value, onChange, disabled }: { value: CardFields; onChange: (next: CardFields) => void; disabled?: boolean }) {
  const [touched, setTouched] = useState<Partial<Record<keyof CardFields, boolean>>>({});
  const errors = validateCard(value);
  const brand = brandOf(value.number);
  const shape = shapeOf(brand);
  const show = (key: keyof CardFields) => (touched[key] || (key !== "holder" && Boolean(errors[key])) ? errors[key] : undefined);
  const blur = (key: keyof CardFields) => () => setTouched((t) => ({ ...t, [key]: true }));
  const set = (patch: Partial<CardFields>) => onChange({ ...value, ...patch });
  return (
    <div className="grid gap-4">
      <CardPreview value={value} />
      <TextField label="Número do cartão" name="cc-number" autoComplete="cc-number" inputMode="numeric" placeholder="0000 0000 0000 0000" value={value.number} disabled={disabled}
        onChange={(e) => set({ number: formatNumber(e.target.value) })} onBlur={blur("number")} error={show("number")} suffix={brand === "unknown" ? undefined : <span className="text-[12.5px] font-semibold text-ink-muted">{BRAND_LABEL[brand]}</span>} />
      <TextField label="Nome no cartão" name="cc-name" autoComplete="cc-name" placeholder="Como está escrito no cartão" value={value.holder} disabled={disabled}
        onChange={(e) => set({ holder: e.target.value.toUpperCase().slice(0, 40) })} onBlur={blur("holder")} error={show("holder")} />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Validade" name="cc-exp" autoComplete="cc-exp" inputMode="numeric" placeholder="MM/AA" maxLength={5} value={value.expiry} disabled={disabled}
          onChange={(e) => set({ expiry: formatExpiry(e.target.value) })} onBlur={blur("expiry")} error={show("expiry")} />
        <TextField label="Código de segurança" name="cc-csc" autoComplete="cc-csc" inputMode="numeric" placeholder={"0".repeat(shape.cvv)} maxLength={shape.cvv} value={value.cvv} disabled={disabled}
          onChange={(e) => set({ cvv: e.target.value.replace(/\D/g, "").slice(0, shape.cvv) })} onBlur={blur("cvv")} error={show("cvv")} />
      </div>
    </div>
  );
}

/** A picture of the card that follows what is typed. Decorative: the fields say the same, so it is hidden from screen readers. */
function CardPreview({ value }: { value: CardFields }) {
  const id = useId();
  const brand = brandOf(value.number);
  const groups = shapeOf(brand).groups;
  const digits = value.number.replace(/\D/g, "");
  const shown = groups.map((size, i) => digits.slice(groups.slice(0, i).reduce((a, b) => a + b, 0), groups.slice(0, i + 1).reduce((a, b) => a + b, 0)).padEnd(size, "•"));
  return (
    <div id={id} aria-hidden="true" className={cx("relative isolate overflow-hidden rounded-2xl bg-nav p-5 text-nav-text shadow-soft", "aspect-[1.7/1] max-h-[188px] w-full max-w-[320px] justify-self-center")}>
      <div className="absolute -top-10 -right-10 -z-10 size-40 rounded-full bg-accent/25" />
      <div className="flex items-center justify-between">
        <CreditCardIcon className="size-6 opacity-80" />
        <span className="text-[13px] font-semibold tracking-wide">{brand === "unknown" ? "" : BRAND_LABEL[brand]}</span>
      </div>
      <p className="num mt-6 text-[19px] tracking-[.12em]">{shown.join(" ")}</p>
      <div className="mt-4 flex items-end justify-between gap-3 text-[12.5px]">
        <span className="min-w-0 truncate uppercase">{value.holder || "Nome no cartão"}</span>
        <span className="num shrink-0">{value.expiry || "MM/AA"}</span>
      </div>
    </div>
  );
}
