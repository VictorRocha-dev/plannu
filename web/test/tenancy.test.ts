import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: null as { user: { id: string; email: string } } | null }));
vi.mock("@/auth", () => ({ auth: async () => mocks.session, unstable_update: async () => null, signOut: async () => null }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const { getControl } = await import("@/server/control/db");
const { requireUser, UnauthorizedError, forgetAccount } = await import("@/server/session");
const { acceptTerms, adoptOwner, deleteAccount, findUserById, OwnerProtectedError, provisionUser, TRIAL_DAYS } = await import("@/server/tenancy/accounts");
const { authBypassed } = await import("@/server/auth-mode");
const { deleteUserAccount } = await import("@/server/tenancy/service");
const { sql } = await import("@/server/sql");

// The control database only (users, terms, subscriptions): the data of each user lives in the API, whose isolation is tested there.

const as = (id: string | null, email = "x@example.com") => {
  mocks.session = id ? { user: { id, email } } : null;
};

beforeEach(() => {
  vi.stubEnv("AUTH_DISABLED", "");
  vi.stubEnv("VERCEL", "");
  as(null);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

async function signUp(email: string): Promise<string> {
  const control = await getControl();
  const user = await provisionUser(control, { email, name: email.split("@")[0] });
  await acceptTerms(control, user.id, { name: user.name ?? "x", version: "test" });
  forgetAccount(user.id);
  return user.id;
}

describe("provisioning", () => {
  it("is idempotent and starts a 7-day trial", async () => {
    const control = await getControl();
    const now = new Date("2026-12-15T12:00:00.000Z");
    const first = await provisionUser(control, { email: "Caio@Example.com", name: "Caio" }, { now });
    const again = await provisionUser(control, { email: "caio@example.com" }, { now: new Date("2026-12-20T00:00:00.000Z") });
    expect(again.id).toBe(first.id);
    expect(first.email).toBe("caio@example.com");
    const subs = await sql(control).all<{ status: string; trial_ends_at: string }>("SELECT status, trial_ends_at FROM subscriptions WHERE user_id = ?", [first.id]);
    expect(subs).toEqual([{ status: "trialing", trial_ends_at: new Date(now.getTime() + TRIAL_DAYS * 86_400_000).toISOString() }]);
  });

  it("makes no database of its own for the user", async () => {
    const control = await getControl();
    const user = await provisionUser(control, { email: "sem-banco@example.com" });
    expect(user.db_ref).toBe("");
  });
});

describe("the owner", () => {
  it("is registered once, with a free subscription", async () => {
    const control = await getControl();
    const first = await adoptOwner(control, { email: "dono@example.com", ref: "data/plannu.db" });
    const again = await adoptOwner(control, { email: "DONO@example.com", ref: "data/plannu.db" });
    expect(first.created).toBe(true);
    expect(again.created).toBe(false);
    expect(again.user.id).toBe(first.user.id);
    expect((await sql(control).get<{ status: string }>("SELECT status FROM subscriptions WHERE user_id = ?", [first.user.id]))!.status).toBe("comp");
    await expect(adoptOwner(control, { email: "dono@example.com", ref: "data/other.db" })).rejects.toThrow();
  });

  it("is who the app acts as with the login off", async () => {
    const control = await getControl();
    const { user } = await adoptOwner(control, { email: "dono@example.com", ref: "data/plannu.db" });
    vi.stubEnv("AUTH_DISABLED", "true");
    vi.stubEnv("OWNER_EMAIL", "dono@example.com");
    expect(await requireUser()).toEqual({ userId: user.id, email: "dono@example.com" });
  });

  it("cannot have the account deleted", async () => {
    const control = await getControl();
    const { user } = await adoptOwner(control, { email: "dono@example.com", ref: "data/plannu.db" });
    vi.stubEnv("OWNER_EMAIL", "dono@example.com");
    await expect(deleteAccount(control, user.id)).rejects.toBeInstanceOf(OwnerProtectedError);
    await expect(deleteUserAccount(user.id)).rejects.toBeInstanceOf(OwnerProtectedError);
    expect((await findUserById(control, user.id))!.status).toBe("active");
  });
});

describe("sessions", () => {
  it("requires a session", async () => {
    as(null);
    await expect(requireUser()).rejects.toBeInstanceOf(UnauthorizedError);
    as("someone-unknown");
    await expect(requireUser()).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("lets a signed-up user in", async () => {
    const id = await signUp("ana@example.com");
    as(id, "ana@example.com");
    expect(await requireUser()).toEqual({ userId: id, email: "ana@example.com" });
  });

  it("asks for the terms before any data", async () => {
    const control = await getControl();
    const user = await provisionUser(control, { email: "novo@example.com" });
    as(user.id, user.email);
    await expect(requireUser()).rejects.toMatchObject({ reason: "terms" });
    expect(await requireUser({ pendingTerms: true })).toEqual({ userId: user.id, email: "novo@example.com" });
  });

  it("never skips the login in production", () => {
    vi.stubEnv("AUTH_DISABLED", "true");
    vi.stubEnv("NODE_ENV", "production");
    expect(authBypassed()).toBe(false);
    vi.stubEnv("NODE_ENV", "development");
    expect(authBypassed()).toBe(true);
    vi.stubEnv("VERCEL", "1");
    expect(authBypassed()).toBe(false);
  });
});

describe("account deletion", () => {
  it("marks the user deleted, ends the session, and a new sign-up starts over", async () => {
    const id = await signUp("sai@example.com");
    const control = await getControl();
    as(id, "sai@example.com");
    await deleteUserAccount(id);
    expect(await findUserById(control, id)).toMatchObject({ status: "deleted", name: null, image: null });
    await expect(requireUser()).rejects.toBeInstanceOf(UnauthorizedError);
    // Signing up again must accept the terms again, and the trial is not given twice.
    const back = await provisionUser(control, { email: "sai@example.com" });
    expect(back).toMatchObject({ id, status: "active", terms_accepted_at: null });
    expect(await sql(control).all("SELECT * FROM subscriptions WHERE user_id = ?", [id])).toHaveLength(1);
  });
});
