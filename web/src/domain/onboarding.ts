// Who is offered the first-use guide. Pure rules, shared by the home and the tests.

export type GuideStatus = "pending" | "dismissed" | "done";

/** What the person already has in the app. */
export type Holdings = { accounts: number; cards: number; /** Categories made by the person (not the ones the system keeps). */ categories: number };

export const hasData = ({ accounts, cards, categories }: Holdings) => accounts + cards + categories > 0;

/**
 * "start": send a brand new account to the guide. "resume": show the quiet line that goes back to it.
 * Nothing for whoever finished it, and nothing to push on whoever already has data without ever dismissing it.
 */
export function guideOffer(status: GuideStatus, holdings: Holdings): "start" | "resume" | null {
  if (status === "dismissed") return "resume";
  if (status === "pending" && !hasData(holdings)) return "start";
  return null;
}
