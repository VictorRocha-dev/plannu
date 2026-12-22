// Version of the Termos de uso and the Política de privacidade. "Criar conta" records it in users.terms_version for each
// person. NOTE: nothing compares it yet: access only checks that terms_accepted_at is set, so raising the version does
// NOT ask people who accepted an older one to accept again (see the delivery report of the 21/12/2026 legal review).
export const TERMS_VERSION = "2026-12-21-preliminar";

/** Date shown on the documents. */
export const TERMS_UPDATED_AT = "21 de dezembro de 2026";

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
