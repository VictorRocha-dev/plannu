"use server";

import { apiWrite, type ActionResult } from "./action";
import { createGrant, revokeGrant, type Grant } from "./admin";

// Actions of the "Acessos gratuitos" tab. The API checks the plannu-admin role, the e-mail and the date.

/** Releases free access to an e-mail: whoever signs in with it (Google or e-mail link) gets the plan for free. */
export async function grantAccessAction(input: { email: string; note: string; endsOn: string }): Promise<ActionResult<Grant>> {
  const email = input.email.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "Informe um e-mail válido." };
  return apiWrite(() => createGrant({ email, ...(input.note.trim() ? { note: input.note.trim() } : {}), ...(input.endsOn ? { endsOn: input.endsOn } : {}) }), "Não foi possível liberar agora. Tente de novo.");
}

export async function revokeGrantAction(id: string): Promise<ActionResult> {
  return apiWrite(async () => {
    await revokeGrant(id);
    return null;
  }, "Não foi possível retirar o acesso agora. Tente de novo.");
}
