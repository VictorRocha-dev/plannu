"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { unstable_update } from "@/auth";
import { TERMS_VERSION } from "@/config/legal";
import { DELETE_CONFIRMATION } from "@/domain/account";
import { authBypassed, safeCallbackUrl } from "./auth-mode";
import { getControl } from "./control/db";
import { endKeycloakSession } from "./keycloak-session";
import { currentAccount, forgetAccount, LOCAL_OWNER_ID, requireUser, UnauthorizedError } from "./session";
import { DEMO_READ_ONLY_MESSAGE } from "@/features/demo/messages";
import { DEMO_USER_ID } from "./demo";
import { acceptTerms, OwnerProtectedError, renameUser } from "./tenancy/accounts";
import { deleteUserAccount } from "./tenancy/service";

// "Criar conta" and "Minha conta": the account in the control database (the data itself is in the user's own database).

export type FormState = { ok?: boolean; error?: string };

/** "Criar conta" and "Minha conta": a person's name. */
const personName = z
  .string()
  .transform((v) => v.replace(/\s+/g, " ").trim())
  .pipe(z.string().min(1, "Informe seu nome.").max(80, "Use até 80 caracteres."));

/** The JWT carries the name and whether the terms were accepted: refreshed from the database (see auth.ts). */
async function refreshSession(userId: string) {
  forgetAccount(userId);
  if (!authBypassed()) await unstable_update({});
}

/** "Criar conta": the name and the acceptance of the Termos de uso and the Política de privacidade. */
export async function completeSignUpAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser({ pendingTerms: true }).catch((err) => {
    if (err instanceof UnauthorizedError) redirect("/login");
    throw err;
  });
  const name = personName.safeParse(formData.get("name") ?? "");
  if (user.userId === DEMO_USER_ID) return { error: DEMO_READ_ONLY_MESSAGE };
  if (!name.success) return { error: name.error.issues[0]?.message ?? "Informe seu nome." };
  if (formData.get("terms") !== "on") return { error: "Para continuar, aceite os Termos de uso e a Política de privacidade." };
  await acceptTerms(await getControl(), user.userId, { name: name.data, version: TERMS_VERSION });
  await refreshSession(user.userId);
  redirect(safeCallbackUrl(formData.get("callbackUrl")?.toString()));
}

export async function renameAccountAction(_previous: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await requireUser();
    // The demo user is shared by every visitor: its row in the control database is never changed from a screen.
    if (user.userId === DEMO_USER_ID) return { error: DEMO_READ_ONLY_MESSAGE };
    const name = personName.safeParse(formData.get("name") ?? "");
    if (!name.success) return { error: name.error.issues[0]?.message ?? "Informe seu nome." };
    if (user.userId === LOCAL_OWNER_ID) return { error: "Rode npm run tenancy:adopt para guardar o nome." };
    await renameUser(await getControl(), user.userId, name.data);
    await refreshSession(user.userId);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    if (err instanceof UnauthorizedError) return { error: err.message };
    console.error(err);
    return { error: "Não foi possível salvar. Tente de novo." };
  }
}

/** "Excluir minha conta": type-to-confirm, then the account and its data are gone and the session ends. */
export async function deleteAccountAction(_previous: FormState, formData: FormData): Promise<FormState> {
  try {
    await requireUser();
    const account = await currentAccount();
    if (account.userId === DEMO_USER_ID) return { error: DEMO_READ_ONLY_MESSAGE };
    if (account.owner) return { error: "A conta do dono não pode ser excluída." };
    if (String(formData.get("confirm") ?? "").trim().toUpperCase() !== DELETE_CONFIRMATION) return { error: `Digite ${DELETE_CONFIRMATION} para confirmar.` };
    await deleteUserAccount(account.userId);
  } catch (err) {
    if (err instanceof UnauthorizedError) return { error: err.message };
    if (err instanceof OwnerProtectedError) return { error: err.message };
    console.error(err);
    return { error: "Não foi possível excluir a conta. Tente de novo." };
  }
  await endKeycloakSession("/login?conta=excluida");
  return { ok: true };
}
