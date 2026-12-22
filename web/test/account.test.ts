import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/server/api-client";

const mocks = vi.hoisted(() => ({
  me: vi.fn(),
  saveName: vi.fn(),
  acceptTerms: vi.fn(),
  requestDeletion: vi.fn(),
  restoreAccount: vi.fn(),
  session: null as null | { user?: { id: string; name?: string }; error?: string; demo?: boolean },
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
}));

vi.mock("@/auth", () => ({ auth: async () => mocks.session }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: <T,>(fn: T) => fn }));
vi.mock("@/server/session-token", () => ({ e2eUser: async () => null }));
vi.mock("@/server/api/me", async (original) => ({
  ...(await original<typeof import("@/server/api/me")>()),
  readMe: mocks.me,
  saveName: mocks.saveName,
  acceptTerms: mocks.acceptTerms,
  requestDeletion: mocks.requestDeletion,
  restoreAccount: mocks.restoreAccount,
}));

const { toMe } = await import("@/server/api/me");
const { currentAccount, forgetAccount, pageUser, requireUser, UnauthorizedError } = await import("@/server/session");
const { acceptNewTermsAction, completeSignUpAction, deleteAccountAction, renameAccountAction, restoreAccountAction } = await import("@/server/account-actions");

const payload = (over: Record<string, unknown> = {}) =>
  toMe({
    userId: "u1",
    email: "ana@example.com",
    name: "Ana",
    account: { state: "ACTIVE", deletionScheduledFor: null },
    terms: { acceptedVersion: "2026-12-22-preliminar", currentVersion: "2026-12-23-preliminar", acceptanceRequired: false },
    ...over,
  } as Parameters<typeof toMe>[0]);

const form = (fields: Record<string, string>) => Object.entries(fields).reduce((data, [key, value]) => (data.set(key, value), data), new FormData());
const problem = (status: number, code?: string) => new ApiError(status, "Erro", "Mensagem da API", undefined, code ? { code } : {});

beforeEach(() => {
  forgetAccount();
  vi.stubEnv("AUTH_DISABLED", "");
  vi.stubEnv("NODE_ENV", "test");
  mocks.session = { user: { id: "kc-1", name: "Ana K" } };
  mocks.me.mockReset().mockResolvedValue(payload());
  for (const fn of [mocks.saveName, mocks.acceptTerms, mocks.requestDeletion, mocks.restoreAccount]) fn.mockReset().mockResolvedValue(payload());
  mocks.redirect.mockClear();
});

describe("toMe", () => {
  it("reads the state, the terms and the date of the deletion from the API's answer", () => {
    const me = payload({ account: { state: "DELETION_SCHEDULED", deletionScheduledFor: "2026-12-30T12:00:00Z" }, terms: { acceptedVersion: null, currentVersion: "v2", acceptanceRequired: true } });
    expect(me).toMatchObject({ state: "deletion_scheduled", deletionScheduledFor: "2026-12-30T12:00:00Z", termsAccepted: false, acceptedBefore: false, termsVersion: "v2" });
  });
  it("calls a blank name no name", () => expect(payload({ name: "  " }).name).toBeNull());
});

describe("who is asking", () => {
  it("is an account that has accepted the terms and is active", async () => {
    await expect(requireUser()).resolves.toEqual({ userId: "u1", email: "ana@example.com" });
  });
  it("asks for sign-in without a session, or after a failed refresh", async () => {
    mocks.session = null;
    await expect(requireUser()).rejects.toMatchObject({ reason: "signed-out" });
    mocks.session = { user: { id: "kc-1" }, error: "RefreshTokenError" };
    await expect(requireUser()).rejects.toMatchObject({ reason: "signed-out" });
  });
  it("sends a first sign-up to Criar conta and a person with older terms to the new ones", async () => {
    mocks.me.mockResolvedValueOnce(payload({ terms: { acceptedVersion: null, currentVersion: "v2", acceptanceRequired: true } }));
    await expect(requireUser()).rejects.toMatchObject({ reason: "terms" });
    await expect(requireUser({ pendingTerms: true })).resolves.toBeTruthy();
    forgetAccount();
    mocks.me.mockResolvedValueOnce(payload({ terms: { acceptedVersion: "v1", currentVersion: "v2", acceptanceRequired: true } }));
    await expect(requireUser()).rejects.toMatchObject({ reason: "new-terms" });
    forgetAccount();
    mocks.me.mockResolvedValueOnce(payload({ terms: { acceptedVersion: "v1", currentVersion: "v2", acceptanceRequired: true } }));
    await expect(pageUser()).rejects.toThrow("redirect:/termos/aceitar");
  });
  it("closes everything but the page of the deletion for an account that waits for it", async () => {
    mocks.me.mockResolvedValue(payload({ account: { state: "DELETION_SCHEDULED", deletionScheduledFor: "2026-12-30T12:00:00Z" } }));
    await expect(requireUser()).rejects.toMatchObject({ reason: "deleting" });
    await expect(requireUser({ allowDeleting: true })).resolves.toBeTruthy();
    await expect(pageUser()).rejects.toThrow("redirect:/conta/exclusao");
    expect((await currentAccount()).deletionScheduledFor).toBe("2026-12-30T12:00:00Z");
  });
  it("asks the API once in a short while, and again after a change", async () => {
    await requireUser();
    await requireUser();
    expect(mocks.me).toHaveBeenCalledTimes(1);
    forgetAccount();
    await requireUser();
    expect(mocks.me).toHaveBeenCalledTimes(2);
  });
  it("is signed out when the API says the token is no good", async () => {
    mocks.me.mockRejectedValue(problem(401));
    await expect(requireUser()).rejects.toBeInstanceOf(UnauthorizedError);
  });
  it("lets the demo through with no account of its own", async () => {
    mocks.session = { user: { id: "plannu-demo-visitor" }, demo: true };
    await expect(requireUser()).resolves.toMatchObject({ userId: "plannu-demo-visitor" });
    expect(mocks.me).not.toHaveBeenCalled();
  });
});

describe("Criar conta", () => {
  beforeEach(() => mocks.me.mockResolvedValue(payload({ terms: { acceptedVersion: null, currentVersion: "v2", acceptanceRequired: true } })));

  it("saves the name, accepts the version in force and goes on", async () => {
    await expect(completeSignUpAction({}, form({ name: "  Ana   Souza ", terms: "on", callbackUrl: "/lancamentos" }))).rejects.toThrow("redirect:/lancamentos");
    expect(mocks.saveName).toHaveBeenCalledWith("Ana Souza");
    expect(mocks.acceptTerms).toHaveBeenCalledWith("v2");
  });
  it("does not go on without the name or the checkbox", async () => {
    expect((await completeSignUpAction({}, form({ name: "", terms: "on" }))).error).toBe("Informe seu nome.");
    expect((await completeSignUpAction({}, form({ name: "Ana" }))).error).toMatch(/aceite os Termos/);
    expect(mocks.acceptTerms).not.toHaveBeenCalled();
  });
  it("says the terms changed when the API answers 409", async () => {
    mocks.acceptTerms.mockRejectedValue(problem(409));
    expect((await completeSignUpAction({}, form({ name: "Ana", terms: "on" }))).error).toMatch(/termos mudaram/);
  });
  it("tells the person when it could not save", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.saveName.mockRejectedValue(problem(502));
    expect((await completeSignUpAction({}, form({ name: "Ana", terms: "on" }))).error).toBe("Não foi possível salvar. Tente de novo.");
  });
});

describe("new terms", () => {
  it("accepts the version in force and goes back to where the person was", async () => {
    mocks.me.mockResolvedValue(payload({ terms: { acceptedVersion: "v1", currentVersion: "v2", acceptanceRequired: true } }));
    await expect(acceptNewTermsAction({}, form({ terms: "on", callbackUrl: "/orcamento" }))).rejects.toThrow("redirect:/orcamento");
    expect(mocks.acceptTerms).toHaveBeenCalledWith("v2");
    expect((await acceptNewTermsAction({}, form({}))).error).toMatch(/aceite os Termos/);
  });
});

describe("Minha conta", () => {
  it("renames with the API's rules and shows its refusal", async () => {
    expect(await renameAccountAction({}, form({ name: "Ana Maria" }))).toEqual({ ok: true });
    expect(mocks.saveName).toHaveBeenCalledWith("Ana Maria");
    mocks.saveName.mockRejectedValue(problem(400));
    expect((await renameAccountAction({}, form({ name: "x" }))).error).toBe("Mensagem da API");
  });

  it("deletes only after the word is typed, and keeps the session", async () => {
    expect((await deleteAccountAction({}, form({ confirm: "talvez" }))).error).toMatch(/Digite EXCLUIR/);
    expect(mocks.requestDeletion).not.toHaveBeenCalled();
    await expect(deleteAccountAction({}, form({ confirm: " excluir " }))).rejects.toThrow("redirect:/conta/exclusao");
    expect(mocks.requestDeletion).toHaveBeenCalledTimes(1);
  });
  it("says nothing was scheduled when the server could not (503)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.requestDeletion.mockRejectedValue(problem(503));
    expect((await deleteAccountAction({}, form({ confirm: "EXCLUIR" }))).error).toMatch(/Nada foi alterado/);
  });
  it("shows why the owner's account cannot be deleted (account_protected)", async () => {
    mocks.requestDeletion.mockRejectedValue(problem(403, "account_protected"));
    expect((await deleteAccountAction({}, form({ confirm: "EXCLUIR" }))).error).toBe("Mensagem da API");
  });
  it("does not delete the demo", async () => {
    mocks.session = { user: { id: "plannu-demo-visitor" }, demo: true };
    expect((await deleteAccountAction({}, form({ confirm: "EXCLUIR" }))).error).toBeTruthy();
    expect(mocks.requestDeletion).not.toHaveBeenCalled();
  });

  it("takes the deletion back and goes home", async () => {
    mocks.me.mockResolvedValue(payload({ account: { state: "DELETION_SCHEDULED", deletionScheduledFor: "2026-12-30T12:00:00Z" } }));
    await expect(restoreAccountAction()).rejects.toThrow("redirect:/");
    expect(mocks.restoreAccount).toHaveBeenCalledTimes(1);
  });
  it("says it is too late when the server already began deleting (409)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.me.mockResolvedValue(payload({ account: { state: "DELETION_SCHEDULED", deletionScheduledFor: "2026-12-30T12:00:00Z" } }));
    mocks.restoreAccount.mockRejectedValue(problem(409, "account_deleting"));
    expect((await restoreAccountAction()).error).toBe("Mensagem da API");
  });
});

describe("account actions at the edges", () => {
  const scheduled = () => payload({ account: { state: "DELETION_SCHEDULED", deletionScheduledFor: "2026-12-30T12:00:00Z" } });

  it("a signed-out person is sent to the login, never shown an error", async () => {
    mocks.session = null;
    await expect(completeSignUpAction({}, form({ name: "Ana", terms: "on" }))).rejects.toThrow("redirect:/login");
    await expect(acceptNewTermsAction({}, form({ terms: "on" }))).rejects.toThrow("redirect:/login");
    expect(mocks.saveName).not.toHaveBeenCalled();
    expect(mocks.acceptTerms).not.toHaveBeenCalled();
  });

  it("an account waiting for deletion is sent to its waiting page when it tries to accept terms", async () => {
    mocks.me.mockResolvedValue(scheduled());
    await expect(completeSignUpAction({}, form({ name: "Ana", terms: "on" }))).rejects.toThrow("redirect:/conta/exclusao");
    await expect(acceptNewTermsAction({}, form({ terms: "on" }))).rejects.toThrow("redirect:/conta/exclusao");
  });

  it("the demo cannot sign up, accept terms or rename, and nothing reaches the API", async () => {
    mocks.session = { user: { id: "plannu-demo-visitor" }, demo: true };
    expect((await completeSignUpAction({}, form({ name: "Ana", terms: "on" }))).error).toBeTruthy();
    expect((await acceptNewTermsAction({}, form({ terms: "on" }))).error).toBeTruthy();
    expect((await renameAccountAction({}, form({ name: "Ana" }))).error).toBeTruthy();
    expect(mocks.saveName).not.toHaveBeenCalled();
    expect(mocks.acceptTerms).not.toHaveBeenCalled();
  });

  it("the new terms say they changed when the API answers 409, and the person is not lost on a failure", async () => {
    mocks.me.mockResolvedValue(payload({ terms: { acceptedVersion: "v1", currentVersion: "v2", acceptanceRequired: true } }));
    mocks.acceptTerms.mockRejectedValueOnce(problem(409));
    expect((await acceptNewTermsAction({}, form({ terms: "on" }))).error).toMatch(/termos mudaram/);
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.acceptTerms.mockRejectedValueOnce(problem(500));
    expect((await acceptNewTermsAction({}, form({ terms: "on" }))).error).toBe("Não foi possível salvar. Tente de novo.");
  });

  it("an empty name is refused before the API is asked, when renaming too", async () => {
    expect((await renameAccountAction({}, form({ name: "   " }))).error).toBe("Informe seu nome.");
    expect(mocks.saveName).not.toHaveBeenCalled();
  });

  it("deleting says it could not when the API is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.requestDeletion.mockRejectedValue(problem(500));
    expect((await deleteAccountAction({}, form({ confirm: "EXCLUIR" }))).error).toBe("Não foi possível excluir a conta. Tente de novo.");
  });

  it("restoring from a signed-out session goes to the login, and says so when the API is down", async () => {
    mocks.session = null;
    await expect(restoreAccountAction()).rejects.toThrow("redirect:/login");
    mocks.session = { user: { id: "kc-1" } };
    mocks.me.mockResolvedValue(scheduled());
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.restoreAccount.mockRejectedValue(problem(500));
    expect((await restoreAccountAction()).error).toBe("Não foi possível voltar atrás agora. Tente de novo.");
  });
});
