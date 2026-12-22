// Ids are the API's UUIDs (v7: they sort by creation time, so ordering by id is ordering by when a row was created).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True for what the API accepts as an id. Anything typed in an address or a query string goes through this before it is used. */
export const isId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** The ids of a comma separated list (a query string); what is not an id is left out. */
export const idList = (value: string | undefined): string[] => (value ?? "").split(",").filter(isId);

/** Creation order of two ids. */
export const compareIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
