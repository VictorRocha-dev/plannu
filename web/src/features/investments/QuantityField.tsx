import { useState, type Ref } from "react";
import { TextField } from "@/components/ui/Field";
import { cleanQuantity, quantityInput, readQuantity } from "./text";

type Props = { label: string; value: number | null; onChange: (value: number | null) => void; decimals: number; hint?: string; error?: string | null; ref?: Ref<HTMLInputElement> };

/** Whole numbers for shares; up to `decimals` places for coins, with a comma. */
export function QuantityField({ label, value, onChange, decimals, hint, error, ref }: Props) {
  const [text, setText] = useState(() => quantityInput(value));
  const [synced, setSynced] = useState(value);
  // Follows a value set from outside ("Tudo") without fighting the typing.
  if (value !== synced) {
    setSynced(value);
    if (readQuantity(text) !== value) setText(quantityInput(value));
  }
  return (
    <TextField
      ref={ref}
      label={label}
      inputMode={decimals ? "decimal" : "numeric"}
      autoComplete="off"
      value={text}
      hint={hint}
      error={error}
      className="[&_input]:tabular-nums"
      onChange={(e) => {
        const next = cleanQuantity(e.target.value, decimals);
        const n = readQuantity(next);
        setText(next);
        setSynced(n);
        onChange(n);
      }}
    />
  );
}
