import type { ReactNode } from "react";
import { BreadcrumbData } from "@/features/seo/BreadcrumbData";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <BreadcrumbData name="Política de privacidade" path="/privacidade" />
      {children}
    </>
  );
}
