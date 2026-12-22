// Rules of a lançamento's attachments, shared by the form (early feedback) and the server (the real check).

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS = 10;
/** How many leading bytes `attachmentType` needs. */
export const SIGNATURE_BYTES = 64;

export type AttachmentMime = "image/png" | "image/jpeg" | "image/webp" | "image/heic" | "application/pdf";

const EXTENSIONS: Record<AttachmentMime, string[]> = {
  "image/png": ["png"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/webp": ["webp"],
  "image/heic": ["heic", "heif"],
  "application/pdf": ["pdf"],
};

/** For the file input. Extensions too: Windows browsers report no MIME type for HEIC. */
export const ATTACHMENT_ACCEPT = [...Object.keys(EXTENSIONS), ...Object.values(EXTENSIONS).flat().map((e) => `.${e}`)].join(",");

export const ATTACHMENT_ERRORS = {
  empty: "O arquivo está vazio.",
  size: "Cada arquivo pode ter até 10 MB.",
  count: `Cada lançamento pode ter até ${MAX_ATTACHMENTS} anexos.`,
  type: "Envie imagens (PNG, JPG, WEBP, HEIC) ou PDF.",
} as const;

const HEIC_BRANDS = ["heic", "heix", "heim", "heis", "hevc", "hevx"];

/** File type by its leading bytes; null when it is none of the accepted ones. The name and the declared type are never trusted. */
export function attachmentType(bytes: Uint8Array): AttachmentMime | null {
  const starts = (...signature: number[]) => bytes.length >= signature.length && signature.every((b, i) => bytes[i] === b);
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  if (text(0, 5) === "%PDF-") return "application/pdf";
  if (text(4, 8) === "ftyp") {
    // ISO media box: the main brand, then the compatible ones. The generic "mif1" also opens AVIF files, so look for a HEIC brand.
    const boxEnd = Math.min(bytes.length, SIGNATURE_BYTES, ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0);
    for (let at = 8; at + 4 <= boxEnd; at += 4) if (at !== 12 && HEIC_BRANDS.includes(text(at, at + 4))) return "image/heic";
  }
  return null;
}

/** Browsers draw these as an image; HEIC only opens in Safari. */
export const hasPreview = (mime: string) => mime === "image/png" || mime === "image/jpeg" || mime === "image/webp";

/** Plain file name: no folders, control or reserved characters, up to 120 characters, ending with an extension of its real type. */
export function attachmentName(name: string, mime: AttachmentMime): string {
  const clean = (name.split(/[\\/]/).pop() ?? "")
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}"<>:|?*]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  const dot = clean.lastIndexOf(".");
  const known = dot > 0 && EXTENSIONS[mime].includes(clean.slice(dot + 1).toLowerCase());
  const base = [...(known ? clean.slice(0, dot) : clean)].slice(0, 120).join("").trim() || "anexo";
  return `${base}.${known ? clean.slice(dot + 1) : EXTENSIONS[mime][0]}`;
}

/** 1536 → "2 KB"; 1572864 → "1,5 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}
