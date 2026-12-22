// Values of the tags field: the id of an existing tag, or "new:<name>" for one that is created together with the lançamento.

const NEW = "new:";

export const newTagValue = (name: string) => `${NEW}${name}`;
export const newTagName = (value: string): string | null => (value.startsWith(NEW) ? value.slice(NEW.length) : null);

/** The typed name when it can become a new tag; null when it is empty or already taken. Case does not count, accents do (as in the database). */
export function tagToCreate(term: string, names: string[]): string | null {
  const name = term.trim().replace(/\s+/g, " ");
  return name && !names.some((n) => n.toLowerCase() === name.toLowerCase()) ? name : null;
}

/** Splits the field's values into what the server action takes. */
export const tagInput = (values: string[]) => ({
  tag_ids: values.filter((v) => newTagName(v) === null).map(Number),
  new_tags: values.map(newTagName).filter((name): name is string => name !== null),
});
