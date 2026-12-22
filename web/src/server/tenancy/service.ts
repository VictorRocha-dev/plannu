import "server-only";
import { getControl } from "../control/db";
import { controlTarget, localUsersDir } from "../control/connect";
import { closeDatabase } from "../db";
import { forgetAccount } from "../session";
import { deleteAccount, findUserById, isOwnerAccount, OwnerProtectedError, provisionUser, type Profile, type UserRow } from "./accounts";
import { platformFromEnv, type DatabasePlatform } from "./platform";

// Accounts for the app: the functions of accounts.ts over the control database of the process and the configured platform.

let platform: DatabasePlatform | undefined;
const currentPlatform = () => (platform ??= platformFromEnv(localUsersDir(controlTarget())));

/** First sign-in of an e-mail (Auth.js createUser): user, trial and database. Idempotent. */
export async function provisionOnSignIn(profile: Profile): Promise<UserRow> {
  return provisionUser(await getControl(), currentPlatform(), profile);
}

/** "Excluir minha conta". Refused for the owner (OwnerProtectedError). */
export async function deleteUserAccount(userId: string): Promise<void> {
  const control = await getControl();
  const user = await findUserById(control, userId);
  if (user && isOwnerAccount(user)) throw new OwnerProtectedError();
  forgetAccount(userId);
  if (user) closeDatabase(user.db_ref);
  try {
    await deleteAccount(control, currentPlatform(), userId);
  } finally {
    forgetAccount(userId);
  }
}
