import "server-only";
import type { Adapter, AdapterUser } from "next-auth/adapters";
import { getControl } from "../control/db";
import { findUserByEmail, findUserById, type UserRow } from "./accounts";
import { provisionOnSignIn } from "./service";

/**
 * Auth.js over the control database. Users are the `users` table (created by the provisioning); there is no table of
 * linked accounts: Keycloak is matched by its verified e-mail. Sessions are JWTs. (No e-mail provider, so no verification tokens.)
 */

const toAdapterUser = (user: UserRow): AdapterUser => ({
  id: user.id,
  email: user.email,
  emailVerified: null,
  name: user.name,
  image: user.image,
  termsAccepted: Boolean(user.terms_accepted_at),
});

const active = (user: UserRow | undefined) => (user?.status === "active" ? toAdapterUser(user) : null);

export function controlAdapter(): Adapter {
  return {
    async createUser(user) {
      return toAdapterUser(await provisionOnSignIn({ email: user.email, name: user.name, image: user.image }));
    },
    async getUser(id) {
      return active(await findUserById(await getControl(), id));
    },
    async getUserByEmail(email) {
      return active(await findUserByEmail(await getControl(), email));
    },
    async getUserByAccount() {
      return null;
    },
    async updateUser(user) {
      const found = await findUserById(await getControl(), user.id);
      if (!found) throw new Error("Conta não encontrada.");
      return toAdapterUser(found);
    },
    async linkAccount() {
      // No table of linked accounts: see above.
    },
  };
}
