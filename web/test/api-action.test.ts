import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {
    constructor() {
      super("Entre de novo.");
    }
  },
}));
vi.mock("../src/server/session-token", () => ({ currentTokens: vi.fn() }));

import { apiRead, apiWrite, SUBSCRIPTION_REQUIRED_MESSAGE } from "../src/server/api/action";
import { ApiError } from "../src/server/api-client";
import { UnauthorizedError } from "../src/server/session";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({});
});

describe("actions that call the API", () => {
  it("refreshes the pages after a change, but not after a read", async () => {
    expect(await apiRead(async () => 1, "Falhou")).toEqual({ ok: true, data: 1 });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(await apiWrite(async () => 2)).toEqual({ ok: true, data: 2 });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("shows the message of the first invalid field, then the problem's detail", async () => {
    const invalid = new ApiError(400, "Dados inválidos", "Confira os campos.", undefined, { errors: [{ field: "name", message: "Informe o nome." }] });
    expect(await apiWrite(() => Promise.reject(invalid))).toEqual({ ok: false, error: "Informe o nome." });
    const conflict = new ApiError(409, "Conflito", "Já existe uma tag com esse nome.");
    expect(await apiWrite(() => Promise.reject(conflict))).toEqual({ ok: false, error: "Já existe uma tag com esse nome." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("hides server failures behind the action's own message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await apiWrite(() => Promise.reject(new ApiError(500, "Internal Server Error", "relation missing")), "Não deu.")).toEqual({ ok: false, error: "Não deu." });
    expect(await apiRead(() => Promise.reject(new TypeError("fetch failed")), "Não deu.")).toEqual({ ok: false, error: "Não deu." });
    log.mockRestore();
  });

  it("shows today's message when the API refuses a write with 402 subscription_required", async () => {
    const refused = new ApiError(402, "Payment Required", "Sua assinatura venceu. Assine para continuar editando.", undefined, { code: "subscription_required" });
    expect(await apiWrite(() => Promise.reject(refused))).toEqual({ ok: false, error: SUBSCRIPTION_REQUIRED_MESSAGE });
    expect(await apiWrite(() => Promise.reject(new ApiError(402, "Payment Required")))).toEqual({ ok: false, error: SUBSCRIPTION_REQUIRED_MESSAGE });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(SUBSCRIPTION_REQUIRED_MESSAGE).toBe("Sua assinatura venceu. Assine para continuar editando.");
  });

  it("does not ask the API anything before the write itself (the API is what blocks)", async () => {
    const work = vi.fn(async () => 1);
    expect(await apiWrite(work)).toEqual({ ok: true, data: 1 });
    expect(work).toHaveBeenCalledOnce();
  });

  it("does no work without a user", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthorizedError("signed-out"));
    const work = vi.fn();
    expect(await apiWrite(work)).toEqual({ ok: false, error: "Entre de novo." });
    expect(work).not.toHaveBeenCalled();
  });
});
