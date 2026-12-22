import { existsSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { deleteBackups } from "../backup";
import { isRemoteRef, localPathOf } from "./refs";

// Where user databases are created and destroyed: local files (development) or Turso through its Platform API (production).

type CreatedDatabase = { ref: string; authToken: string | null };

export interface DatabasePlatform {
  /** Creates the database of a user, or answers the one already there (idempotent). It is empty: the caller migrates it. */
  create(userId: string): Promise<CreatedDatabase>;
  /** Removes the database `create` made for this user, for good. One that is already gone is not an error. */
  destroy(userId: string, ref: string): Promise<void>;
}

/** data/users/<id>.db (beside the control file). The file itself is created when it is first opened. */
export function localPlatform(usersDir: string): DatabasePlatform {
  return {
    async create(userId) {
      if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error("Identificador de usuário inválido.");
      return { ref: `${usersDir}/${userId}.db`, authToken: null };
    },
    async destroy(userId, ref) {
      const file = localPathOf(ref);
      if (!file || !ref.replace(/\\/g, "/").endsWith(`/${userId}.db`)) throw new Error("Este banco não é o arquivo da conta.");
      deleteBackups(file);
      try {
        for (const suffix of ["", "-wal", "-shm", "-journal"]) if (existsSync(file + suffix)) rmSync(file + suffix, { force: true });
      } catch (err) {
        // Windows keeps a file that libSQL opened locked until the process ends: its contents go now, the empty file stays.
        if (!["EPERM", "EBUSY"].includes((err as NodeJS.ErrnoException).code ?? "")) throw err;
        wipeDatabase(file);
        console.warn(`Banco esvaziado; o arquivo será liberado quando o servidor parar: ${file}`);
      }
    },
  };
}

/** Drops every table of a database file and compacts it, so none of its data is left on disk. */
function wipeDatabase(file: string) {
  const db = new DatabaseSync(file);
  try {
    db.exec("PRAGMA foreign_keys = OFF; PRAGMA busy_timeout = 5000");
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[];
    for (const { name } of tables) db.exec(`DROP TABLE IF EXISTS "${name.replace(/"/g, '""')}"`);
    db.exec("PRAGMA wal_checkpoint(TRUNCATE); VACUUM");
  } finally {
    db.close();
  }
}

export type TursoConfig = { apiToken: string; org: string; group: string; /** Injected in tests. */ fetch?: typeof fetch; baseUrl?: string };

/** Turso database name of a user: lower-case letters, digits and dashes. */
const tursoName = (userId: string) => `u-${userId.toLowerCase().replace(/[^a-z0-9-]/g, "")}`;

/**
 * Turso Platform API: one database per user in TURSO_GROUP, with a token that opens only that database.
 * https://docs.turso.tech/api-reference
 */
export function tursoPlatform({ apiToken, org, group, fetch: call = fetch, baseUrl = "https://api.turso.tech" }: TursoConfig): DatabasePlatform {
  const api = async (method: string, path: string, body?: unknown) => {
    const res = await call(`${baseUrl}/v1/organizations/${encodeURIComponent(org)}${path}`, {
      method,
      headers: { Authorization: `Bearer ${apiToken}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return res;
  };
  const fail = async (what: string, res: Response) => new Error(`Turso: ${what} falhou (${res.status}) ${(await res.text().catch(() => "")).slice(0, 200)}`);

  return {
    async create(userId) {
      const name = tursoName(userId);
      let res = await api("POST", "/databases", { name, group });
      // Already there (a retry after a failure): use it.
      if (res.status === 409) res = await api("GET", `/databases/${name}`);
      if (!res.ok) throw await fail("criar o banco", res);
      const { database } = (await res.json()) as { database?: { Hostname?: string } };
      if (!database?.Hostname) throw new Error("Turso: resposta sem o endereço do banco.");
      const token = await api("POST", `/databases/${name}/auth/tokens?authorization=full-access`);
      if (!token.ok) throw await fail("gerar o token do banco", token);
      const { jwt } = (await token.json()) as { jwt?: string };
      if (!jwt) throw new Error("Turso: resposta sem o token do banco.");
      return { ref: `libsql://${database.Hostname}`, authToken: jwt };
    },
    async destroy(userId, ref) {
      const name = tursoName(userId);
      // Only the database made for this user: its host starts with its name (<name>-<org>.<region>.turso.io).
      if (!isRemoteRef(ref) || !new URL(ref.replace(/^[a-z]+:/i, "https:")).hostname.startsWith(`${name}-`)) throw new Error("Este banco não é o da conta no Turso.");
      const res = await api("DELETE", `/databases/${encodeURIComponent(name)}`);
      if (!res.ok && res.status !== 404) throw await fail("excluir o banco", res);
    },
  };
}

/** Turso when TURSO_API_TOKEN, TURSO_ORG and TURSO_GROUP are set; local files otherwise (never in production on Vercel). */
export function platformFromEnv(usersDir: string): DatabasePlatform {
  const { TURSO_API_TOKEN: apiToken, TURSO_ORG: org, TURSO_GROUP: group } = process.env;
  if (apiToken && org && group) return tursoPlatform({ apiToken, org, group });
  if (process.env.VERCEL) throw new Error("TURSO_API_TOKEN, TURSO_ORG e TURSO_GROUP são necessários para criar contas em produção.");
  return localPlatform(usersDir);
}
