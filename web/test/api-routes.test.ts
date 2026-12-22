import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  requireWritable: vi.fn(),
  addAttachment: vi.fn(),
  attachmentFile: vi.fn(),
  readEvolution: vi.fn(),
  exportTransactionsCsv: vi.fn(),
  exportDataArchive: vi.fn(),
}));
vi.mock("../src/server/route-guard", () => ({ authorize: mocks.authorize }));
vi.mock("../src/server/billing/access", () => ({
  requireWritable: mocks.requireWritable,
  subscriptionErrorMessage: (error: unknown) => (error instanceof Error && error.name === "SubscriptionRequired" ? "Sua assinatura venceu. Assine para continuar editando." : null),
}));
vi.mock("../src/server/api/attachments", () => ({ addAttachment: mocks.addAttachment, attachmentFile: mocks.attachmentFile }));
vi.mock("../src/server/api/investments", () => ({ readEvolution: mocks.readEvolution }));
vi.mock("../src/server/api/export", () => ({ exportTransactionsCsv: mocks.exportTransactionsCsv, exportDataArchive: mocks.exportDataArchive }));

import { NextRequest } from "next/server";
import { MAX_ATTACHMENT_BYTES } from "../src/domain/attachments";
import { ApiError } from "../src/server/api-client";
import { apiFailure } from "../src/server/api/route";

const { POST } = await import("../src/app/api/attachments/route");
const { GET: getFile } = await import("../src/app/api/attachments/[id]/route");
const { GET: getEvolution } = await import("../src/app/api/investments/evolution/route");
const { GET: getCsv } = await import("../src/app/api/export/route");
const { GET: getArchive } = await import("../src/app/api/conta/exportar/route");

const TX = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const FILE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
const denied = () => Response.json({ error: "Não autenticado." }, { status: 401 });

const upload = (transaction: string, content: Uint8Array, headers: Record<string, string> = {}) =>
  POST(new Request(`http://localhost/api/attachments?transaction=${transaction}`, { method: "POST", body: content as BodyInit, headers: { "x-file-name": encodeURIComponent("Nota março.png"), ...headers } }));
const download = (id: string, query = "") => getFile(new Request(`http://localhost/api/attachments/${id}${query}`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorize.mockResolvedValue({ user: { userId: "u" } });
  mocks.requireWritable.mockResolvedValue(undefined);
});

describe("attachment routes", () => {
  it("sends the file and its decoded name to the API and answers 201 with the attachment", async () => {
    mocks.addAttachment.mockResolvedValue({ id: FILE, name: "Nota março.png" });
    const response = await upload(TX, PNG);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: FILE, name: "Nota março.png" });
    expect(mocks.addAttachment).toHaveBeenCalledWith({ transaction_id: TX, name: "Nota março.png", content: PNG, content_length: PNG.length });
    expect(mocks.authorize).toHaveBeenCalledWith(expect.any(Request), "upload");
  });

  it("refuses other sites, bad ids, cut and large bodies before calling the API", async () => {
    expect((await upload(TX, PNG, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await upload("abc", PNG)).status).toBe(400);
    expect((await upload(TX, PNG, { "content-length": String(PNG.length + 5) })).status).toBe(400);
    expect((await upload(TX, PNG, { "content-length": String(MAX_ATTACHMENT_BYTES + 1) })).status).toBe(413);
    expect(mocks.addAttachment).not.toHaveBeenCalled();
  });

  it("answers what authorize denies, and 403 when the subscription only allows reading", async () => {
    mocks.authorize.mockResolvedValueOnce({ denied: denied() });
    expect((await upload(TX, PNG)).status).toBe(401);
    const expired = new Error("expired");
    expired.name = "SubscriptionRequired";
    mocks.requireWritable.mockRejectedValueOnce(expired);
    const response = await upload(TX, PNG);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Sua assinatura venceu. Assine para continuar editando." });
    expect(mocks.addAttachment).not.toHaveBeenCalled();
  });

  it("shows the API's message for a file it refuses, and hides a failure behind its own", async () => {
    mocks.addAttachment.mockRejectedValueOnce(new ApiError(400, "Invalid", "Envie PDF, PNG, JPG, WebP ou HEIC."));
    const refused = await upload(TX, PNG);
    expect([refused.status, await refused.json()]).toEqual([400, { error: "Envie PDF, PNG, JPG, WebP ou HEIC." }]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.addAttachment.mockRejectedValueOnce(new ApiError(500, "Boom"));
    const failed = await upload(TX, PNG);
    expect([failed.status, await failed.json()]).toEqual([500, { error: "Não foi possível anexar o arquivo." }]);
  });

  it("serves the API's file as it comes, asking for the download when the query has it", async () => {
    mocks.attachmentFile.mockResolvedValue(new Response(PNG, { headers: { "content-type": "image/png", "x-content-type-options": "nosniff" } }));
    const shown = await download(FILE);
    expect(shown.headers.get("x-content-type-options")).toBe("nosniff");
    expect(mocks.attachmentFile).toHaveBeenCalledWith(FILE, { download: false });
    await download(FILE, "?download=1");
    expect(mocks.attachmentFile).toHaveBeenLastCalledWith(FILE, { download: true });
  });

  it("answers 404 for a bad id, a missing file or an API 404, and 401 when denied", async () => {
    expect((await download("abc")).status).toBe(404);
    mocks.attachmentFile.mockResolvedValueOnce(null);
    expect((await download(FILE)).status).toBe(404);
    mocks.attachmentFile.mockRejectedValueOnce(new ApiError(404, "Not Found"));
    expect(await (await download(FILE)).json()).toEqual({ error: "Anexo não encontrado." });
    mocks.authorize.mockResolvedValueOnce({ denied: denied() });
    expect((await download(FILE)).status).toBe(401);
  });
});

describe("the other routes", () => {
  it("evolution validates the range and answers the API's series", async () => {
    mocks.readEvolution.mockResolvedValue({ points: [] });
    expect((await getEvolution(new NextRequest("http://localhost/api/investments/evolution?range=nope"))).status).toBe(400);
    const ok = await getEvolution(new NextRequest("http://localhost/api/investments/evolution?range=1m"));
    expect(await ok.json()).toEqual({ points: [] });
    expect(mocks.readEvolution).toHaveBeenCalledWith("1m");
  });

  it("export routes check the user and stream what the API made", async () => {
    mocks.exportTransactionsCsv.mockResolvedValue(new Response("csv"));
    mocks.exportDataArchive.mockResolvedValue(new Response("zip"));
    expect(await (await getCsv(new Request("http://localhost/api/export"))).text()).toBe("csv");
    expect(await (await getArchive(new Request("http://localhost/api/conta/exportar"))).text()).toBe("zip");
    expect(mocks.authorize).toHaveBeenLastCalledWith(expect.any(Request), "import");
    mocks.authorize.mockResolvedValueOnce({ denied: denied() });
    expect((await getCsv(new Request("http://localhost/api/export"))).status).toBe(401);
  });
});

describe("apiFailure", () => {
  const failed = { status: 502, error: "Fora do ar." };

  it("keeps 401, 404 and 429, passes other 4xx through and hides the rest", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await apiFailure(new ApiError(401, "x"), { failed })).status).toBe(401);
    const missing = apiFailure(new ApiError(404, "x"), { notFound: "Sumiu.", failed });
    expect([missing.status, await missing.json()]).toEqual([404, { error: "Sumiu." }]);
    const many = apiFailure(new ApiError(429, "x"), { failed });
    expect([many.status, many.headers.get("Retry-After")]).toEqual([429, "60"]);
    expect(apiFailure(new ApiError(409, "x", "Conflito."), { failed }).status).toBe(409);
    const down = apiFailure(new ApiError(503, "x"), { failed });
    expect([down.status, await down.json()]).toEqual([502, { error: "Fora do ar." }]);
    expect(apiFailure(new TypeError("fetch failed"), { failed }).status).toBe(502);
  });
});
