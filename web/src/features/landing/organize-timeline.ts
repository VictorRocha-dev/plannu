import { LINES, STEP_ORDER } from "./statement";

// The script of the flow, in milliseconds: three acts that hand the stage from one column to the next. Pure, so it can be tested;
// the component only asks what moment it is.

export type Beat = {
  /** The column that is open: 1 files, 2 the work, 3 the result. */
  phase: 1 | 2 | 3;
  /** Steps of the checklist that are done. */
  done: number;
  /** New entries that have replaced their skeleton. */
  rows: number;
  /** The summary has taken the place of the list. */
  result: boolean;
  /** The check at the top of the summary. */
  resolved: boolean;
};

export const FILES_END = 2900;
const STEP = 1050;
const STEPS_START = FILES_END + 450;
/** When the step of this index ticks. */
export const tickAt = (index: number) => STEPS_START + index * STEP + 900;
const WORK_END = tickAt(STEP_ORDER.length - 1) + 900;
const ROWS_START = WORK_END + 900;
const ROW = 520;
export const RESULT_AT = ROWS_START + LINES.length * ROW + 1100;
export const RESOLVED_AT = RESULT_AT + 1900;
/** The loop: it rests a good while on the finished panel before starting again. */
export const LENGTH = RESOLVED_AT + 4200;
export const WORK_START = FILES_END;
export const LIST_START = WORK_END;
export const rowAt = (index: number) => ROWS_START + index * ROW;

export const FINISHED: Beat = { phase: 3, done: STEP_ORDER.length, rows: LINES.length, result: true, resolved: true };

export function beatAt(ms: number): Beat {
  return {
    phase: ms < FILES_END ? 1 : ms < LIST_START ? 2 : 3,
    done: STEP_ORDER.filter((_, i) => ms >= tickAt(i)).length,
    rows: LINES.filter((_, i) => ms >= rowAt(i)).length,
    result: ms >= RESULT_AT,
    resolved: ms >= RESOLVED_AT,
  };
}

export const sameBeat = (a: Beat, b: Beat) => a.phase === b.phase && a.done === b.done && a.rows === b.rows && a.result === b.result && a.resolved === b.resolved;
