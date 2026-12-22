import { isQuoted } from "@/domain/investments";
import type { Account } from "@/domain/types";
import type { Holding, MoneySide, Portfolio } from "@/server/investments";

// Choices of the dialogs that add a move to an investment. Pure functions.

export type DialogKind = "buy" | "sell" | "dividend" | "value";

/** Money of an investment account that is not in any open investment. */
export function spareOf(portfolio: Pick<Portfolio, "accounts" | "holdings">, accountId: number): number {
  const balance = portfolio.accounts.find((a) => a.id === accountId)?.balance_cents ?? 0;
  return balance - portfolio.holdings.reduce((sum, h) => (h.account_id === accountId && !h.closed ? sum + h.cost_cents : sum), 0);
}

/** The checking account in the Saldo Geral, or the first one there. */
export const everydayAccount = (accounts: Account[]) => accounts.find((a) => a.kind === "checking" && a.include_in_total) ?? accounts.find((a) => a.include_in_total) ?? accounts[0] ?? null;

/** Value of a choice of the other side: "here", "before" or "a<id>". */
export type SideValue = string;

export const sideValue = (side: MoneySide): SideValue => (side.type === "account" ? `a${side.id}` : side.type);
export const sideFrom = (value: SideValue): MoneySide => (value === "here" || value === "before" ? { type: value } : { type: "account", id: Number(value.slice(1)) });

/** Accounts on the other side, without the investment's own one (that one is "here"). */
export const otherAccounts = (holding: Holding, accounts: Account[]) => accounts.filter((a) => a.id !== holding.account_id);

/**
 * Where the money starts: buying, from the account's own spare money, or else from the everyday account; selling a quoted
 * one, it stays in the broker, as it does in real life; redeeming fixed income, it goes to the everyday account; what an
 * investment pays lands where it is.
 */
export function defaultSide(kind: DialogKind, holding: Holding, accounts: Account[], spare: number): MoneySide {
  const own = holding.account_id !== null;
  const everyday = everydayAccount(otherAccounts(holding, accounts));
  const toEveryday: MoneySide = everyday ? { type: "account", id: everyday.id } : own ? { type: "here" } : { type: "before" };
  switch (kind) {
    case "buy":
      return own && spare > 0 ? { type: "here" } : everyday ? { type: "account", id: everyday.id } : own ? { type: "here" } : { type: "before" };
    case "sell":
      return own && isQuoted(holding.class) ? { type: "here" } : toEveryday;
    case "dividend":
      return own ? { type: "here" } : toEveryday;
    case "value":
      return { type: "here" };
  }
}

/** What the money does, in words, for the line under the choice. `target` names the account picked. */
export function sideNote(kind: DialogKind, side: MoneySide, target: string): string {
  if (kind === "value") return "Só muda quanto ele vale. As contas não mudam.";
  if (kind === "dividend") return `Entra como receita em ${target}.`;
  if (side.type === "before") return "As outras contas não mudam.";
  if (side.type === "here") return kind === "buy" ? `Usa o dinheiro que já estava em ${target}.` : `O dinheiro fica em ${target}.`;
  return "Uma transferência entre as suas contas.";
}
