import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/auth";
import { DEMO_APP } from "@/config/app-base";
import { ApiError } from "./api-client";
import { readMe, type Me } from "./api/me";
import { authBypassed } from "./auth-mode";
import { DEMO_EMAIL, DEMO_NAME, DEMO_USER_ID } from "./demo";
import { e2eUser } from "./session-token";

// Who is asking: the Keycloak session (Auth.js keeps its tokens) and, for everything about the account (name, terms, deletion),
// GET /me of the Spring API. The web has no database of its own.

export type SessionUser = { userId: string; email: string };

export type Account = SessionUser & {
  name: string | null;
  image: string | null;
  /** The terms in force are accepted. */
  termsAccepted: boolean;
  /** Some version was accepted before: a newer one is asked as "what changed". */
  acceptedTermsBefore: boolean;
  /** The version in force, which "Criar conta" and the new-terms page record. */
  termsVersion: string;
  /** When the data is deleted, while the account waits for it (ISO instant). */
  deletionScheduledFor: string | null;
};

export type UnauthorizedReason = "signed-out" | "terms" | "new-terms" | "deleting";

/** No session, terms not accepted (first time or a new version) or an account waiting to be deleted. Route Handlers answer 401, actions say why. */
export class UnauthorizedError extends Error {
  constructor(readonly reason: UnauthorizedReason) {
    super(
      reason === "terms"
        ? "Conclua a criação da conta."
        : reason === "new-terms"
          ? "Os termos mudaram. Leia e aceite para continuar."
          : reason === "deleting"
            ? "Sua conta está aguardando a exclusão."
            : "Sessão expirada. Entre de novo.",
    );
  }
}

/** The pages of the account that waits for its deletion and of the terms that changed. */
export const DELETION_PAGE = "/conta/exclusao";
export const NEW_TERMS_PAGE = "/termos/aceitar";

// A short memory of /me, so every action and page does not ask the API again. Any change of the account clears it.
const TTL = 10_000;
const MAX_REMEMBERED = 500;
const g = globalThis as unknown as { plannuAccounts?: Map<string, { at: number; me: Me }> };
const remembered = (g.plannuAccounts ??= new Map());

/** Called after every change of the account (name, terms, deletion, restore): the next read asks the API. */
export const forgetAccount = () => remembered.clear();

async function meOf(key: string): Promise<Me> {
  const hit = remembered.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.me;
  const me = await readMe().catch((error) => {
    if (error instanceof ApiError && error.status === 401) throw new UnauthorizedError("signed-out");
    throw error;
  });
  if (remembered.size >= MAX_REMEMBERED) remembered.delete(remembered.keys().next().value!);
  remembered.set(key, { at: Date.now(), me });
  return me;
}

/**
 * The account of this request (once per request). Throws UnauthorizedError without a valid session.
 * With the login off (local use and the test harness) the person is the one the token names; the harness user `acc-...`
 * is the only one whose terms are checked there, so the other specs do not stop at "Criar conta".
 */
export const currentAccount = cache(async (): Promise<Account> => {
  // The live demo: a shared example account, read only, with no session and no account of its own in the API.
  if (DEMO_APP) return { userId: DEMO_USER_ID, email: DEMO_EMAIL, name: DEMO_NAME, image: null, termsAccepted: true, acceptedTermsBefore: true, termsVersion: "", deletionScheduledFor: null };
  const bypass = authBypassed();
  const session = bypass ? null : await auth();
  const id = session?.user?.id;
  // A failed Keycloak refresh (session.error) counts as signed out: the user logs in again.
  if (!bypass && (!id || session?.error)) throw new UnauthorizedError("signed-out");
  const e2e = bypass ? await e2eUser() : null;
  const me = await meOf(bypass ? `local:${e2e ?? ""}` : id!);
  const checksTerms = !bypass || Boolean(e2e?.startsWith("acc-"));
  return {
    userId: me.userId,
    email: me.email,
    name: me.name ?? session?.user?.name ?? null,
    image: session?.user?.image ?? null,
    termsAccepted: checksTerms ? me.termsAccepted : true,
    acceptedTermsBefore: me.acceptedBefore,
    termsVersion: me.termsVersion,
    deletionScheduledFor: me.state === "active" ? null : (me.deletionScheduledFor ?? new Date(0).toISOString()),
  };
});

type Options = {
  /** Lets the "Criar conta" step and the new-terms page through. */
  pendingTerms?: boolean;
  /** Lets the page of the account waiting for deletion, and the download of the data, through. */
  allowDeleting?: boolean;
};

/**
 * The one check of every server action, Route Handler and page that reads data: the signed-in user, who has accepted the
 * terms and whose account is not waiting to be deleted. Throws UnauthorizedError otherwise.
 */
export async function requireUser(options: Options = {}): Promise<SessionUser> {
  const account = await currentAccount();
  if (account.deletionScheduledFor && !options.allowDeleting) throw new UnauthorizedError("deleting");
  if (!account.termsAccepted && !options.pendingTerms) throw new UnauthorizedError(account.acceptedTermsBefore ? "new-terms" : "terms");
  return { userId: account.userId, email: account.email };
}

/** Where each reason sends a person. */
export const pageFor = (reason: UnauthorizedReason) => (reason === "terms" ? "/criar-conta" : reason === "new-terms" ? NEW_TERMS_PAGE : reason === "deleting" ? DELETION_PAGE : "/login");

/** requireUser for pages and layouts: instead of throwing, it sends to the login, to "Criar conta", to the new terms or to the page of the deletion. */
export async function pageUser(options: Options = {}): Promise<SessionUser> {
  try {
    return await requireUser(options);
  } catch (err) {
    if (err instanceof UnauthorizedError) redirect(pageFor(err.reason));
    throw err;
  }
}
