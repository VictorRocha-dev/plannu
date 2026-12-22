// Version of the Termos de uso and the Política de privacidade. "Criar conta" records it in users.terms_version for each
// person. NOTE: nothing compares it yet: access only checks that terms_accepted_at is set, so raising the version does
// NOT ask people who accepted an older one to accept again (see the delivery report of the 21/12/2026 legal review).
export const TERMS_VERSION = "2026-12-22-preliminar";

/** Date shown on the documents. */
export const TERMS_UPDATED_AT = "22 de dezembro de 2026";

export type LegalEntity = { razaoSocial: string; cnpj: string; emailContato: string; emailEncarregado: string; endereco: string };

/**
 * Who answers for the service, from COMPANY_RAZAO_SOCIAL, COMPANY_CNPJ, COMPANY_EMAIL_CONTATO, COMPANY_EMAIL_ENCARREGADO and COMPANY_ENDERECO.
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
  };
}

/** True while a value is still the {{PLACEHOLDER}} of the draft: screens that are not legal text hide it instead of showing it. */
export const isPlaceholder = (value: string) => /^\{\{.*\}\}$/.test(value);

const hasAddress = (email: string) => Boolean(email.trim()) && !isPlaceholder(email);

/**
 * How the documents say to reach us, as the end of a sentence ("fale conosco ..."): "por e-mail, em x@y.com" when the
 * address is set, and "pelos canais de contato informados no site" while it is not. A {{PLACEHOLDER}} never reaches the screen.
 *
 * BEFORE THE PUBLIC LAUNCH a real contact channel must exist (COMPANY_EMAIL_CONTATO and COMPANY_EMAIL_ENCARREGADO, or a
 * form on the site): the LGPD asks for a way to reach the data protection officer, and the 7-day refund is asked through it.
 */
export const reach = (email: string): string => (hasAddress(email) ? `por e-mail, em ${email}` : "pelos canais de contato informados no site");

/** "Suporte: a@x. Encarregado de dados: b@x." with the addresses set; one sentence about the site's channels without them. */
export function contactsLine(entity: Pick<LegalEntity, "emailContato" | "emailEncarregado">): string {
  const parts = [hasAddress(entity.emailContato) && `Suporte: ${entity.emailContato}.`, hasAddress(entity.emailEncarregado) && `Encarregado de dados: ${entity.emailEncarregado}.`].filter(Boolean);
  return parts.length ? parts.join(" ") : "Suporte e encarregado de dados: pelos canais de contato informados no site.";
}
