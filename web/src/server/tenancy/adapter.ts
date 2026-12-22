import "server-only";
import type { Adapter, AdapterUser } from "next-auth/adapters";
import { getControl } from "../control/db";
import { sql } from "../sql";
import { findUserByEmail, findUserById, type UserRow } from "./accounts";
import { provisionOnSignIn } from "./service";

/**
 * Auth.js over the control database. Users are the `users` table (created by the provisioning); there is no table of
 * linked accounts: Google is matched by its verified e-mail, the same address a magic link proves. Sessions are JWTs.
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
    async createVerificationToken(token) {
      const q = sql(await getControl());
      await q.run("DELETE FROM verification_tokens WHERE expires < ?", [new Date().toISOString()]);
      await q.run("INSERT INTO verification_tokens (identifier, token, expires) VALUES (?, ?, ?)", [token.identifier, token.token, token.expires.toISOString()]);
      return token;
    },
    async useVerificationToken({ identifier, token }) {
      const q = sql(await getControl());
      const row = await q.get<{ identifier: string; token: string; expires: string }>("DELETE FROM verification_tokens WHERE identifier = ? AND token = ? RETURNING identifier, token, expires", [identifier, token]);
      return row ? { identifier: row.identifier, token: row.token, expires: new Date(row.expires) } : null;
    },
  };
}
