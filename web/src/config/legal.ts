// Version of the Termos de uso and the Política de privacidade. Raising it asks every user to accept them again
// (users.terms_version keeps the one each person accepted).
export const TERMS_VERSION = "2026-12-15-preliminar";

/** Date shown on the documents. */
export const TERMS_UPDATED_AT = "15 de dezembro de 2026";

export type LegalEntity = { razaoSocial: string; cnpj: string; emailContato: string; emailEncarregado: string };

/**
 * Who answers for the service, from COMPANY_RAZAO_SOCIAL, COMPANY_CNPJ, COMPANY_EMAIL_CONTATO and COMPANY_EMAIL_ENCARREGADO.
 * Unset values stay as the {{PLACEHOLDER}} of the draft, so nothing is made up.
 */
export function legalEntity(): LegalEntity {
  const env = (name: string, placeholder: string) => process.env[name]?.trim() || `{{${placeholder}}}`;
  return {
    razaoSocial: env("COMPANY_RAZAO_SOCIAL", "RAZAO_SOCIAL"),
    cnpj: env("COMPANY_CNPJ", "CNPJ"),
    emailContato: env("COMPANY_EMAIL_CONTATO", "EMAIL_CONTATO"),
    emailEncarregado: env("COMPANY_EMAIL_ENCARREGADO", "EMAIL_ENCARREGADO"),
  };
}
