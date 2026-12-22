import "server-only";
import { ApiError } from "../api-client";
import { apiErrorMessage } from "./action";
import { archiveCard, deleteAccount, saveAccount, saveCard, type AccountInput, type CardInput } from "./accounts";
import { categoryUsage, deleteCategory, deleteTag, saveCategory, saveTag, type CategoryInput } from "./catalog";
import { readOnboarding, saveOnboarding } from "./preferences";

// What the first-use guide saves when a step is confirmed. Each step sends everything it shows: what is new is created, what
// has an id is updated, what was taken out is removed. The items are saved at the same time and each one answers on its own,
// so one that fails never hides the others, and asking again never creates twice.

export type Op<I> = { /** The key of the item on the screen. */ key: string; /** Its id once saved. */ id: string | null; remove?: boolean; input: I };
export type ItemResult = { key: string; id?: string; removed?: true; error?: string };

/** An answer for the person, not a failure of the system. */
class Refused extends Error {}

const FAILURE = "Não foi possível salvar. Tente de novo.";

async function settle<I>(ops: Op<I>[], save: (input: I, id?: string) => Promise<string>, remove: (id: string) => Promise<void>): Promise<ItemResult[]> {
  return Promise.all(
    ops.map(async ({ key, id, remove: removing, input }): Promise<ItemResult> => {
      try {
        if (removing) {
          if (id) await remove(id);
          return { key, removed: true };
        }
        return { key, id: await save(input, id ?? undefined) };
      } catch (error) {
        if (error instanceof Refused) return { key, error: error.message };
        if (error instanceof ApiError && error.status < 500) return { key, error: apiErrorMessage(error) };
        console.error(error);
        return { key, error: FAILURE };
      }
    }),
  );
}

export const saveAccounts = (ops: Op<AccountInput>[]) => settle(ops, saveAccount, deleteAccount);

/** A card leaves the guide by being archived: its purchases, if any, stay. */
export const saveCards = (ops: Op<CardInput>[]) => settle(ops, saveCard, (id) => archiveCard(id, true));

export async function saveCategories(ops: Op<CategoryInput>[]): Promise<ItemResult[]> {
  const used = ops.some((o) => o.remove && o.id) ? await categoryUsage() : {};
  return settle(ops, saveCategory, async (id) => {
    if (used[id]) throw new Refused("Esta categoria já tem lançamentos. Para tirá-la, use a página de categorias.");
    await deleteCategory(id);
  });
}

export const saveTags = (ops: Op<{ name: string }>[]) => settle(ops, ({ name }, id) => saveTag(name, id), deleteTag);

/** The first thing done in the guide takes it out of "never started": leaving by closing the tab can then be picked up again. */
export async function markStarted(): Promise<void> {
  if ((await readOnboarding()) === "pending") await saveOnboarding("dismissed");
}
