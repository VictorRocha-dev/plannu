"use server";

import { apiWrite, type ActionResult } from "./action";
import { saveOnboarding, savePreferences, type OnboardingStatus, type Preferences } from "./preferences";

export async function savePreferencesAction(preferences: Preferences): Promise<ActionResult> {
  return apiWrite(async () => {
    await savePreferences(preferences);
    return null;
  });
}

/** "Fazer depois" and "Concluir" of the first-use guide. */
export async function saveOnboardingAction(status: OnboardingStatus): Promise<ActionResult> {
  return apiWrite(async () => {
    await saveOnboarding(status);
    return null;
  });
}
