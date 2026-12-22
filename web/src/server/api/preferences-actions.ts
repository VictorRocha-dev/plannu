"use server";

import { apiWrite, type ActionResult } from "./action";
import { savePreferences, type Preferences } from "./preferences";

export async function savePreferencesAction(preferences: Preferences): Promise<ActionResult> {
  return apiWrite(async () => {
    await savePreferences(preferences);
    return null;
  });
}
