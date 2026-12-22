"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Button, type ButtonVariant } from "@/components/ui/Button";

/** Submit button that shows a spinner while its form's server action runs. */
export function SubmitButton({ children, variant = "secondary", name, value, className }: { children: ReactNode; variant?: ButtonVariant; name?: string; value?: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="lg" variant={variant} name={name} value={value} loading={pending} className={className}>
      {children}
    </Button>
  );
}
