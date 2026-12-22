"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/auth";
import { DELETE_CONFIRMATION } from "@/domain/account";
import { DEMO_READ_ONLY_MESSAGE } from "@/features/demo/messages";
import { ApiError } from "./api-client";
import { apiErrorMessage } from "./api/action";
import { acceptTerms, requestDeletion, restoreAccount, saveName } from "./api/me";
import { authBypassed, safeCallbackUrl } from "./auth-mode";
import { currentAccount, DELETION_PAGE, forgetAccount, pageFor, requireUser, UnauthorizedError } from "./session";

// "Criar conta", the new terms and "Minha conta": the account lives in the Spring API (GET/PATCH/DELETE /me, POST /me/terms and /me/restore).

export type FormState = { ok?: boolean; error?: string };

/** A person's name, as the API takes it (spaces collapsed, up to 80 characters). */
const personName = z
  .string()
  .transform((v) => v.replace(/\s+/g, " ").trim())
  .pipe(z.string().min(1, "Informe seu nome.").max(80, "Use até 80 caracteres."));

const isDemo = async () => !authBypassed() && (await auth())?.demo === true;

const GENERIC = "Não foi possível salvar. Tente de novo.";

/** The message for the person: the API's own for a refusal, a generic one when the API is down. */
function failure(error: unknown, fallback = GENERIC): string {
  if (error instanceof UnauthorizedError) return error.message;
  if (error instanceof ApiError && error.status < 500) return apiErrorMessage(error);
  console.error(error);
  return fallback;
}

/** "Criar conta": the name and the acceptance of the Termos de uso and the Política de privacidade. */
export async function completeSignUpAction(_previous: FormState, formData: FormData): Promise<FormState> {
  let to: string;
  try {
    await requireUser({ pendingTerms: true });
    if (await isDemo()) return { error: DEMO_READ_ONLY_MESSAGE };
    const name = personName.safeParse(formData.get("name") ?? "");
    if (!name.success) return { error: name.error.issues[0]?.message ?? "Informe seu nome." };
    if (formData.get("terms") !== "on") return { error: "Para continuar, aceite os Termos de uso e a Política de privacidade." };
    const account = await currentAccount();
    await saveName(name.data);
    await acceptTerms(account.termsVersion);
    forgetAccount();
    to = safeCallbackUrl(formData.get("callbackUrl")?.toString());
  } catch (error) {
    if (error instanceof UnauthorizedError && error.reason === "signed-out") redirect("/login");
    if (error instanceof UnauthorizedError && error.reason === "deleting") redirect(DELETION_PAGE);
    if (error instanceof ApiError && error.status === 409) return { error: "Os termos mudaram enquanto você lia. Recarregue a página e leia de novo." };
    return { error: failure(error) };
  }
  redirect(to);
}

/** Terms newer than the ones the person accepted: read what changed, accept, go on. */
export async function acceptNewTermsAction(_previous: FormState, formData: FormData): Promise<FormState> {
  let to: string;
  try {
    await requireUser({ pendingTerms: true });
    if (await isDemo()) return { error: DEMO_READ_ONLY_MESSAGE };
    if (formData.get("terms") !== "on") return { error: "Para continuar, aceite os Termos de uso e a Política de privacidade." };
    await acceptTerms((await currentAccount()).termsVersion);
    forgetAccount();
    to = safeCallbackUrl(formData.get("callbackUrl")?.toString());
  } catch (error) {
    if (error instanceof UnauthorizedError && error.reason === "signed-out") redirect("/login");
    if (error instanceof UnauthorizedError && error.reason === "deleting") redirect(DELETION_PAGE);
    if (error instanceof ApiError && error.status === 409) return { error: "Os termos mudaram enquanto você lia. Recarregue a página e leia de novo." };
    return { error: failure(error) };
  }
  redirect(to);
}

export async function renameAccountAction(_previous: FormState, formData: FormData): Promise<FormState> {
  try {
    await requireUser();
    if (await isDemo()) return { error: DEMO_READ_ONLY_MESSAGE };
    const name = personName.safeParse(formData.get("name") ?? "");
    if (!name.success) return { error: name.error.issues[0]?.message ?? "Informe seu nome." };
    await saveName(name.data);
    forgetAccount();
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    return { error: failure(error) };
  }
}

/**
 * "Excluir minha conta": type the word, then the API schedules the deletion for 7 days from now and closes the account. The
 * session stays: the person needs it to see the date and to go back. Refused for the owner's and the demo's accounts (the API says so).
 */
export async function deleteAccountAction(_previous: FormState, formData: FormData): Promise<FormState> {
  try {
    await requireUser();
    if (await isDemo()) return { error: DEMO_READ_ONLY_MESSAGE };
    if (String(formData.get("confirm") ?? "").trim().toUpperCase() !== DELETE_CONFIRMATION) return { error: `Digite ${DELETE_CONFIRMATION} para confirmar.` };
    await requestDeletion();
    forgetAccount();
  } catch (error) {
    if (error instanceof ApiError && error.status === 503) return { error: "Não foi possível agendar a exclusão agora. Nada foi alterado na sua conta. Tente de novo em instantes." };
    return { error: failure(error, "Não foi possível excluir a conta. Tente de novo.") };
  }
  revalidatePath("/", "layout");
  redirect(DELETION_PAGE);
}

/** "Voltar atrás": the account comes back as it was. After the server began deleting, it is too late and the API says so. */
export async function restoreAccountAction(): Promise<FormState> {
  try {
    await requireUser({ allowDeleting: true });
    await restoreAccount();
    forgetAccount();
  } catch (error) {
    if (error instanceof UnauthorizedError && error.reason !== "deleting") redirect(pageFor(error.reason));
    return { error: failure(error, "Não foi possível voltar atrás agora. Tente de novo.") };
  }
  revalidatePath("/", "layout");
  redirect("/");
}
