// "Excluir minha conta": the word typed to confirm it.
export const DELETE_CONFIRMATION = "EXCLUIR";

/** Days between asking for the deletion and the data being deleted (the API's PLANNU_ACCOUNT_DELETION_GRACE, 7 by default). */
export const DELETION_GRACE_DAYS = 7;

/** "29/12/2026" for an instant, on the clock of Brasília (the API says dates the same way). */
export const deletionDateLabel = (instant: string): string => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(instant));

/** The instant the data would be deleted if the deletion were asked at `now`. */
export const deletionInstantFrom = (now: Date): string => new Date(now.getTime() + DELETION_GRACE_DAYS * 86_400_000).toISOString();
