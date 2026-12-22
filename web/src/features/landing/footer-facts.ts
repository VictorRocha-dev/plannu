import { isPlaceholder, type LegalEntity } from "@/config/legal";

export type FooterFact = { label: string; value: string; href?: string };

/** The company data the footer shows. A value still at its {{PLACEHOLDER}} is left out, never shown. */
export function footerFacts(entity: LegalEntity): FooterFact[] {
  const facts: FooterFact[] = [
    { label: "Razão social", value: entity.razaoSocial },
    { label: "CNPJ", value: entity.cnpj },
    { label: "Endereço", value: entity.endereco },
    { label: "Contato", value: entity.emailContato, href: `mailto:${entity.emailContato}` },
    { label: "Telefone", value: entity.telefone, href: `tel:${entity.telefone.replace(/[^+\d]/g, "")}` },
  ];
  return facts.filter((fact) => fact.value && !isPlaceholder(fact.value));
}
