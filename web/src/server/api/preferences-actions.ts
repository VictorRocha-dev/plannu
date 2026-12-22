"use server";

import type { ActionResult } from "../actions";
import { apiWrite } from "./action";
import { savePreferences, type Preferences } from "./preferences";

export async function savePreferencesAction(preferences: Preferences): Promise<ActionResult> {
  return apiWrite(async () => {
    await savePreferences(preferences);
    return null;
  });
}
