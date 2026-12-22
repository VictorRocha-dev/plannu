import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), revalidatePath: vi.fn(), requireWritable: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("../src/server/session", () => ({ requireUser: mocks.requireUser, UnauthorizedError: class UnauthorizedError extends Error {
    constructor() {
      super("Entre de novo.");
    }
  },
}));
vi.mock("../src/server/billing/access", () => {
  const SUBSCRIPTION_REQUIRED_MESSAGE = "Sua assinatura venceu. Assine para continuar editando.";
  class SubscriptionRequired extends Error {
    constructor() {
      super(SUBSCRIPTION_REQUIRED_MESSAGE);
    }
  }
  return { SUBSCRIPTION_REQUIRED_MESSAGE, SubscriptionRequired, requireWritable: mocks.requireWritable, subscriptionErrorMessage: (err: unknown) => (err instanceof SubscriptionRequired ? err.message : null) };
});
vi.mock("../src/server/session-token", () => ({ currentTokens: vi.fn() }));

import { apiRead, apiWrite } from "../src/server/api/action";
import { SUBSCRIPTION_REQUIRED_MESSAGE, SubscriptionRequired } from "../src/server/billing/access";
import { ApiError } from "../src/server/api-client";
import { UnauthorizedError } from "../src/server/session";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({});
  mocks.requireWritable.mockResolvedValue(undefined);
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

  it("refuses a change when the subscription only allows reading, but still reads", async () => {
    mocks.requireWritable.mockRejectedValue(new SubscriptionRequired());
    const work = vi.fn(async () => 1);
    expect(await apiWrite(work)).toEqual({ ok: false, error: SUBSCRIPTION_REQUIRED_MESSAGE });
    expect(work).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(await apiRead(work, "Falhou")).toEqual({ ok: true, data: 1 });
  });

  it("does no work without a user", async () => {
    mocks.requireUser.mockRejectedValue(new UnauthorizedError("signed-out"));
    const work = vi.fn();
    expect(await apiWrite(work)).toEqual({ ok: false, error: "Entre de novo." });
    expect(work).not.toHaveBeenCalled();
  });
});
