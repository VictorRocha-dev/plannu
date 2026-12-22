import "server-only";
import { getControl } from "../control/db";
import { forgetAccount } from "../session";
import { deleteAccount, findUserById, isOwnerAccount, OwnerProtectedError, provisionUser, type Profile, type UserRow } from "./accounts";

// Accounts for the app: the functions of accounts.ts over the control database of the process.

/** First sign-in of an e-mail (Auth.js createUser): user and trial. Idempotent. */
export async function provisionOnSignIn(profile: Profile): Promise<UserRow> {
  return provisionUser(await getControl(), profile);
}

/** "Excluir minha conta". Refused for the owner (OwnerProtectedError). */
export async function deleteUserAccount(userId: string): Promise<void> {
  const control = await getControl();
  const user = await findUserById(control, userId);
  if (user && isOwnerAccount(user)) throw new OwnerProtectedError();
  forgetAccount(userId);
  try {
    await deleteAccount(control, userId);
  } finally {
    forgetAccount(userId);
  }
}
