import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/auth";
import { authBypassed } from "./auth-mode";
import { getControl } from "./control/db";
import { databaseToken, findUserByEmail, findUserById, isOwnerAccount, type UserRow } from "./tenancy/accounts";
import { isRemoteRef, legacyRef, ownerEmail } from "./tenancy/refs";

// Who is asking: the signed-in user (from the session and the control database), or the owner when the login is off locally.

export type SessionUser = { userId: string; email: string };

export type Account = SessionUser & {
  name: string | null;
  image: string | null;
  /** Where the user's data is (users.db_ref) and its token on Turso. */
  dbRef: string;
  dbToken: string | null;
  termsAccepted: boolean;
  owner: boolean;
};

export type UnauthorizedReason = "signed-out" | "inactive" | "terms";

/** No session, an account that no longer exists, or the terms not accepted yet. Route Handlers answer 401, actions "Sessão expirada". */
export class UnauthorizedError extends Error {
  constructor(readonly reason: UnauthorizedReason) {
    super(reason === "terms" ? "Conclua a criação da conta." : "Sessão expirada. Entre de novo.");
  }
}

/** Owner without an account row yet (login off and `npm run tenancy:adopt` not run): the database from before accounts. */
export const LOCAL_OWNER_ID = "local-owner";

// A short memory of accounts, so every action does not ask the control database. Deletion clears its entry.
const TTL = 15_000;
const MAX_REMEMBERED = 500;
const g = globalThis as unknown as { plannuAccounts?: Map<string, { at: number; account: Account | null }> };
const remembered = (g.plannuAccounts ??= new Map());

export const forgetAccount = (userId: string) => remembered.delete(userId);

async function toAccount(user: UserRow): Promise<Account> {
  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    image: user.image,
    dbRef: user.db_ref,
    dbToken: await databaseToken(await getControl(), user),
    termsAccepted: Boolean(user.terms_accepted_at),
    owner: isOwnerAccount(user),
  };
}

async function accountById(userId: string): Promise<Account | null> {
  const hit = remembered.get(userId);
  if (hit && Date.now() - hit.at < TTL) return hit.account;
  const user = await findUserById(await getControl(), userId);
  const account = user?.status === "active" ? await toAccount(user) : null;
  if (remembered.size >= MAX_REMEMBERED) remembered.delete(remembered.keys().next().value!);
  remembered.set(userId, { at: Date.now(), account });
  return account;
}

async function ownerAccount(): Promise<Account> {
  const email = ownerEmail();
  const user = email ? await findUserByEmail(await getControl(), email) : undefined;
  if (user?.status === "active") return { ...(await toAccount(user)), termsAccepted: true, owner: true };
  const ref = legacyRef();
  return {
    userId: LOCAL_OWNER_ID,
    email: email ?? "local",
    name: null,
    image: null,
    dbRef: ref,
    dbToken: isRemoteRef(ref) ? (process.env.TURSO_AUTH_TOKEN ?? null) : null,
    termsAccepted: true,
    owner: true,
  };
}

/** The account of this request (once per request). Throws UnauthorizedError without a valid session. */
export const currentAccount = cache(async (): Promise<Account> => {
  if (authBypassed()) return ownerAccount();
  const session = await auth();
  const id = session?.user?.id;
  // A failed Keycloak refresh (session.error) counts as signed out: the user logs in again.
  if (!id || session.error) throw new UnauthorizedError("signed-out");
  const account = await accountById(id);
  if (!account) throw new UnauthorizedError("inactive");
  return account;
});

/**
 * The one check of every server action, Route Handler and page that reads data: the signed-in user, who has accepted the
 * terms (`pendingTerms` lets the "Criar conta" step through). Throws UnauthorizedError otherwise.
 */
export async function requireUser(options: { pendingTerms?: boolean } = {}): Promise<SessionUser> {
  const account = await currentAccount();
  if (!account.termsAccepted && !options.pendingTerms) throw new UnauthorizedError("terms");
  return { userId: account.userId, email: account.email };
}

/** requireUser for pages and layouts: instead of throwing, it sends to the login or to the "Criar conta" step. */
export async function pageUser(options: { pendingTerms?: boolean } = {}): Promise<SessionUser> {
  try {
    return await requireUser(options);
  } catch (err) {
    if (err instanceof UnauthorizedError) redirect(err.reason === "terms" ? "/criar-conta" : "/login");
    throw err;
  }
}
