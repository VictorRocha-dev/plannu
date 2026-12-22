import { useId, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/Field";
import { notify } from "@/components/ui/Toaster";
import { addDays } from "@/domain/dates";
import { updateInvestmentAction } from "@/server/api/investments-actions";
import type { Holding } from "@/server/api/investments";
import { followTerms } from "./classes";
import { FixedFields, type FixedValues } from "./FixedFields";

/** The name, and how a fixed income yields. The moves stay as they are. */
export function EditDialog({ holding: h, onClose }: { holding: Holding; onClose: () => void }) {
  const fixed = h.class === "fixed";
  const [values, setValues] = useState<FixedValues>({
    product: h.product ?? "cdb",
    index: h.terms?.index ?? "cdi",
    rate: h.terms?.rate ?? null,
    maturity: h.terms?.maturity ?? "",
    name: h.name,
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const formId = useId();
  const first = h.moves.at(-1)?.date ?? null;
  const problem = !values.name.trim()
    ? "Informe um nome."
    : fixed && values.index !== "savings" && !(values.rate && values.rate > 0)
      ? "Informe a taxa."
      : fixed && values.maturity && first && values.maturity < addDays(first, 1)
        ? "O vencimento precisa ser depois da primeira aplicação."
        : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending || problem) return;
    start(async () => {
      setError(null);
      const r = await updateInvestmentAction(h.id, {
        name: values.name.trim(),
        product: fixed ? values.product : null,
        terms: fixed ? { index: values.index, rate: values.index === "savings" ? 0 : (values.rate ?? 0), maturity: values.maturity || null } : null,
      });
      if (!r.ok) return setError(r.error);
      notify.success("Investimento atualizado.");
      onClose();
    });
  };

  return (
    <Dialog writes
      open
      onClose={() => !pending && onClose()}
      size={fixed ? "md" : "sm"}
      title="Editar investimento"
      footer={
        <>
          {error || (problem && fixed) ? (
            <p role="alert" className="w-full text-[14px] font-medium text-danger">
              {error ?? problem}
            </p>
          ) : null}
          <Button onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} variant="primary" loading={pending} disabled={Boolean(problem)}>
            Salvar
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4">
        {fixed ? (
          <FixedFields {...values} onChange={(patch) => setValues((v) => ({ ...v, ...patch, ...followTerms(v, patch) }))} />
        ) : (
          <TextField label="Nome" value={values.name} autoComplete="off" maxLength={80} onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))} error={values.name.trim() ? null : "Informe um nome."} hint={h.symbol ? `O código ${h.symbol} continua o mesmo.` : undefined} />
        )}
      </form>
    </Dialog>
  );
}
