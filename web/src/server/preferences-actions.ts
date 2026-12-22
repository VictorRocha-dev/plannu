"use server";

import { writeAction } from "./action-guard";
import type { ActionResult } from "./actions";
import { savePreferences, type Preferences } from "./preferences";
import * as v from "./validation";

export async function savePreferencesAction(preferences: Preferences): Promise<ActionResult> {
  return writeAction(async (q) => {
    await savePreferences(q, v.check(v.preferences, preferences));
    return null;
  });
}
