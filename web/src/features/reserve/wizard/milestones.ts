import { defaultMilestones, normalizeMilestones } from "@/domain/reserve";

// Rows of the milestones editor. Pure functions.

/** One step below the target; `key` keeps the field while others are added or removed. */
export type StepRow = {
  key: number;
  cents: number | null;
  /** The target went below it. It is out of the plan, and comes back if the target grows again. */
  dropped?: boolean;
};

export const toRows = (steps: number[], target: number): StepRow[] => steps.filter((v) => v < target).map((cents, key) => ({ key, cents }));

export const suggestedRows = (target: number) => toRows(defaultMilestones(target), target);

/** A step has to come before the target. */
export const isPastTarget = (row: StepRow, target: number) => !row.dropped && target > 0 && row.cents !== null && row.cents >= target;

export const rowCents = (rows: StepRow[]) => rows.flatMap((row) => (row.dropped ? [] : (row.cents ?? [])));

/** Same steps as the suggestion, in any order. Empty rows do not count. */
export const isSuggestion = (rows: StepRow[], target: number) => !rows.some((row) => isPastTarget(row, target)) && normalizeMilestones(rowCents(rows), target).join() === defaultMilestones(target).join();

/**
 * Rows after the target changed. Suggested ones are made again; the user's own stay, without those the new target leaves
 * behind. Those are only set aside: a money field goes through small values while a number is typed.
 */
export const followTarget = (rows: StepRow[], own: boolean, target: number): StepRow[] => (own ? rows.map((row) => ({ ...row, dropped: row.cents !== null && row.cents >= target })) : suggestedRows(target));
