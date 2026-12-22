import { crc32, deflateRawSync } from "node:zlib";

// A small ZIP writer: one entry at a time, so a large export never sits whole in memory. Text is deflated; files that are
// already compressed (images, PDFs) are stored as they are. No ZIP64: up to 65 535 entries and 4 GB.

export type ZipEntry = { name: string; data: Uint8Array; /** Deflate it (text, JSON). */ compress?: boolean; date?: Date };

const encoder = new TextEncoder();
const MAX_ENTRIES = 0xffff;
const MAX_SIZE = 0xffffffff;

function dosDateTime(d: Date) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

/** Bytes of a ZIP file, in pieces, from entries produced one by one. */
export async function* zipStream(entries: AsyncIterable<ZipEntry> | Iterable<ZipEntry>): AsyncGenerator<Uint8Array> {
  const central: Uint8Array[] = [];
  let offset = 0;
  let count = 0;
  for await (const entry of entries) {
    if (++count > MAX_ENTRIES) throw new Error("Arquivos demais para um ZIP.");
    const name = encoder.encode(entry.name.replace(/\\/g, "/").replace(/^\/+/, ""));
    const body = entry.compress ? new Uint8Array(deflateRawSync(entry.data)) : entry.data;
    const method = entry.compress ? 8 : 0;
    const crc = crc32(entry.data) >>> 0;
    const { time, date } = dosDateTime(entry.date ?? new Date());
    if (body.length > MAX_SIZE || entry.data.length > MAX_SIZE || offset > MAX_SIZE) throw new Error("Arquivo grande demais para um ZIP.");

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // names in UTF-8
    local.setUint16(8, method, true);
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, body.length, true);
    local.setUint32(22, entry.data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);

    const head = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x02014b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 20, true);
    head.setUint16(8, 0x0800, true);
    head.setUint16(10, method, true);
    head.setUint16(12, time, true);
    head.setUint16(14, date, true);
    head.setUint32(16, crc, true);
    head.setUint32(20, body.length, true);
    head.setUint32(24, entry.data.length, true);
    head.setUint16(28, name.length, true);
    head.setUint32(42, offset, true);
    central.push(new Uint8Array(head.buffer), name);

    yield new Uint8Array(local.buffer);
    yield name;
    yield body;
    offset += 30 + name.length + body.length;
  }
  const size = central.reduce((n, part) => n + part.length, 0);
  for (const part of central) yield part;
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, count, true);
  end.setUint16(10, count, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  yield new Uint8Array(end.buffer);
}

/** The whole ZIP at once (tests, small files). */
export async function zipBytes(entries: Iterable<ZipEntry> | AsyncIterable<ZipEntry>): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  for await (const part of zipStream(entries)) parts.push(part);
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
