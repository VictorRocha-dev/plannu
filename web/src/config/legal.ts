// Version of the Termos de uso and the Política de privacidade in force. It must be the same as the API's PLANNU_TERMS_VERSION:
// the API records it with "Criar conta" and with the acceptance of newer terms (POST /me/terms) and says, in GET /me, when a
// person has to accept again. Start it with the date, so a newer one always compares as later.
export const TERMS_VERSION = "2026-12-23";

/** Date shown on the documents. */
export const TERMS_UPDATED_AT = "22 de dezembro de 2026";

export type LegalEntity = { razaoSocial: string; cnpj: string; emailContato: string; emailEncarregado: string; endereco: string; telefone: string };

/**
 * Who answers for the service, from COMPANY_RAZAO_SOCIAL, COMPANY_CNPJ, COMPANY_EMAIL_CONTATO, COMPANY_EMAIL_ENCARREGADO, COMPANY_ENDERECO and COMPANY_TELEFONE.
 * Unset values stay as the {{PLACEHOLDER}} of the draft, so nothing is made up.
 */
export function legalEntity(): LegalEntity {
  const env = (name: string, placeholder: string) => process.env[name]?.trim() || `{{${placeholder}}}`;
  return {
    razaoSocial: env("COMPANY_RAZAO_SOCIAL", "RAZAO_SOCIAL"),
    cnpj: env("COMPANY_CNPJ", "CNPJ"),
    emailContato: env("COMPANY_EMAIL_CONTATO", "EMAIL_CONTATO"),
    emailEncarregado: env("COMPANY_EMAIL_ENCARREGADO", "EMAIL_ENCARREGADO"),
    endereco: env("COMPANY_ENDERECO", "ENDERECO"),
    telefone: env("COMPANY_TELEFONE", "TELEFONE"),
  };
}

/** True while a value is still the {{PLACEHOLDER}} of the draft: screens that are not legal text hide it instead of showing it. */
export const isPlaceholder = (value: string) => /^\{\{.*\}\}$/.test(value);

const isSet = (value: string) => Boolean(value.trim()) && !isPlaceholder(value);

/**
 * How the documents say to reach us, as the end of a sentence ("fale conosco ..."): "por e-mail, em x@y.com" when the
 * address is set, and "pelos canais de contato informados no site" while it is not. A {{PLACEHOLDER}} never reaches the screen.
 *
 * BEFORE THE PUBLIC LAUNCH a real contact channel must exist (COMPANY_EMAIL_CONTATO and COMPANY_EMAIL_ENCARREGADO, or a
 * form on the site): the LGPD asks for a way to reach the data protection officer, and the 7-day refund is asked through it.
 */
export const reach = (email: string): string => (isSet(email) ? `por e-mail, em ${email}` : "pelos canais de contato informados no site");

/** "Suporte: a@x. Telefone: +55... Encarregado de dados: b@x." with what is set; one sentence about the site's channels without them. */
export function contactsLine(entity: Pick<LegalEntity, "emailContato" | "emailEncarregado" | "telefone">): string {
  const parts = [
    isSet(entity.emailContato) && `Suporte: ${entity.emailContato}.`,
    isSet(entity.telefone) && `Telefone: ${entity.telefone}.`,
    isSet(entity.emailEncarregado) && `Encarregado de dados: ${entity.emailEncarregado}.`,
  ].filter(Boolean);
  return parts.length ? parts.join(" ") : "Suporte e encarregado de dados: pelos canais de contato informados no site.";
}

/** What changed in the version in force, said to whoever accepted an older one. Rewrite it with every new version. */
export const TERMS_CHANGES: readonly string[] = [
  "Excluir a conta passou a ter um prazo de 7 dias: você pode voltar atrás nesse período, e só depois disso os dados são apagados.",
  "A Política de privacidade agora diz o que fica guardado depois da exclusão e por quanto tempo (registros de cobrança e fiscais, trilha de auditoria da exclusão e cópias de segurança).",
  "Passamos a enviar e-mails sobre a conta: exclusão agendada, conta restaurada e conta excluída.",
];
