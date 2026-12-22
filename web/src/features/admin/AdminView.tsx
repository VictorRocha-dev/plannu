import { Page } from "@/components/layout/Page";
import { TabNav } from "@/components/common/TabNav";
import type { ReactNode } from "react";

export type AdminSection = "assinaturas" | "pessoas" | "acessos" | "servidor";

export const SECTIONS: { key: AdminSection; label: string; href: string }[] = [
  { key: "assinaturas", label: "Assinaturas", href: "/admin" },
  { key: "pessoas", label: "Pessoas", href: "/admin?secao=pessoas" },
  { key: "acessos", label: "Acessos gratuitos", href: "/admin?secao=acessos" },
  { key: "servidor", label: "Servidor", href: "/admin?secao=servidor" },
];

export const sectionOf = (value: string | string[] | undefined): AdminSection => {
  const v = Array.isArray(value) ? value[0] : value;
  return SECTIONS.some((s) => s.key === v) ? (v as AdminSection) : "assinaturas";
};

/** /admin: the owner's panel. The sections are links, so each one loads only its own numbers. */
export function AdminView({ section, children }: { section: AdminSection; children: ReactNode }) {
  return (
    <Page title="Administração" description="Assinaturas, pessoas, acessos gratuitos e saúde do servidor. Aqui só entram números, datas e os motivos de quem cancelou, sem o nome, e nunca o que cada pessoa registrou.">
      <div className="mb-5 border-b border-line">
        <TabNav label="Seções da administração" tabs={SECTIONS.map((s) => ({ href: s.href, label: s.label, active: s.key === section }))} className="max-sm:gap-6" />
      </div>
      {children}
    </Page>
  );
}
