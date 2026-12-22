import { describe, expect, it } from "vitest";
import { attachmentType, formatFileSize } from "@/domain/attachments";

const bytes = (...head: (number | string)[]) => new Uint8Array([...head.flatMap((h) => (typeof h === "string" ? [...h].map((c) => c.charCodeAt(0)) : [h])), 1, 2, 3, 4]);
const PNG = bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a);
const PDF = bytes("%PDF-1.7");
const HEIC = bytes(0, 0, 0, 24, "ftypmif1", 0, 0, 0, 0, "mif1heic");
const AVIF = bytes(0, 0, 0, 24, "ftypmif1", 0, 0, 0, 0, "mif1avif");

describe("attachment type", () => {
  it("reads the type from the content", () => {
    expect(attachmentType(PNG)).toBe("image/png");
    expect(attachmentType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(attachmentType(bytes("RIFF", 0, 0, 0, 0, "WEBP"))).toBe("image/webp");
    expect(attachmentType(HEIC)).toBe("image/heic");
    expect(attachmentType(PDF)).toBe("application/pdf");
  });

  it("refuses anything else, including look-alikes", () => {
    for (const content of [bytes("<html>"), bytes("<svg"), bytes("MZ"), bytes("RIFF", 0, 0, 0, 0, "WAVE"), AVIF, bytes("GIF89a"), new Uint8Array()]) expect(attachmentType(content)).toBeNull();
  });

  it("formats sizes", () => {
    expect([formatFileSize(900), formatFileSize(1536), formatFileSize(1572864)]).toEqual(["900 B", "2 KB", "1,5 MB"]);
  });
});

