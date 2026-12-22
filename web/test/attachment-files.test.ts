import { afterEach, describe, expect, it, vi } from "vitest";
import { readFiles, savedItem, uploadFiles } from "@/components/finance/attachments/files";
import { ATTACHMENT_ERRORS, MAX_ATTACHMENT_BYTES } from "@/domain/attachments";

afterEach(() => vi.unstubAllGlobals());

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (name: string, extra = 16) => new File([new Uint8Array([...PNG, ...new Array(extra).fill(0)])], name, { type: "image/png" });

describe("picking attachments", () => {
  it("accepts what its first bytes say is an image, whatever the name claims", async () => {
    const { items, errors } = await readFiles([png("recibo.txt")], 5);
    expect(errors).toEqual([]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: "recibo.txt", mime: "image/png" });
  });

  it("reports an empty file, a file that is not an image or PDF, and one over the size, each by name", async () => {
    const big = { name: "grande.png", size: MAX_ATTACHMENT_BYTES + 1, slice: () => ({ arrayBuffer: async () => new Uint8Array(PNG).buffer }) } as unknown as File;
    const { items, errors } = await readFiles([new File([], "vazio.png"), new File(["texto qualquer"], "nota.png"), big], 5);
    expect(items).toEqual([]);
    expect(errors).toEqual([`vazio.png: ${ATTACHMENT_ERRORS.empty}`, `nota.png: ${ATTACHMENT_ERRORS.type}`, `grande.png: ${ATTACHMENT_ERRORS.size}`]);
  });

  it("keeps only as many as still fit and says which ones did not", async () => {
    const { items, errors } = await readFiles([png("a.png"), png("b.png"), png("c.png")], 2);
    expect(items.map((i) => i.name)).toEqual(["a.png", "b.png"]);
    expect(errors).toEqual([`c.png: ${ATTACHMENT_ERRORS.count}`]);
    expect(new Set(items.map((i) => i.key)).size).toBe(2);
  });

  it("an attachment already saved is listed by its id", () => {
    expect(savedItem({ id: 7, name: "nota.pdf", mime: "application/pdf", size: 10 } as never)).toEqual({ key: "a7", id: 7, name: "nota.pdf", mime: "application/pdf", size: 10 });
  });
});

describe("sending attachments", () => {
  it("sends only the new ones, one by one, with the name encoded, and answers which were saved", async () => {
    const { items } = await readFiles([png("recibo de março.png")], 5);
    const fetchMock = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await uploadFiles("t1", [savedItem({ id: 1, name: "velho.png", mime: "image/png", size: 1 } as never), ...items]);
    expect(result).toEqual({ saved: [items[0].key], errors: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/attachments?transaction=t1");
    expect((init.headers as Record<string, string>)["X-File-Name"]).toBe(encodeURIComponent("recibo de março.png"));
  });

  it("says what the server refused, or a plain sentence when it gave no reason", async () => {
    const { items } = await readFiles([png("a.png"), png("b.png")], 5);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ error: "Limite de anexos." }, { status: 422 })).mockResolvedValueOnce(new Response("oops", { status: 500 })));
    const result = await uploadFiles("t1", items);
    expect(result.saved).toEqual([]);
    expect(result.errors).toEqual(["a.png: Limite de anexos.", "b.png: não foi possível enviar."]);
  });

  it("a lost connection is reported for that file and the next one still goes", async () => {
    const { items } = await readFiles([png("a.png"), png("b.png")], 5);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce(new Response(null, { status: 201 })));
    const result = await uploadFiles("t1", items);
    expect(result.errors).toEqual(["a.png: não foi possível enviar. Verifique a conexão."]);
    expect(result.saved).toEqual([items[1].key]);
  });
});
