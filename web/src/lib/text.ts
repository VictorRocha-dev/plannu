/** Lowercase text without accents, for client-side search. */
export function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Picks the singular or plural form in pt-BR: plural(2, 'proposta', 'propostas') -> "2 propostas". */
export function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

