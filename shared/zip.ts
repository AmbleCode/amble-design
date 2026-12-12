/**
 * A small ZIP writer: STORE only (no compression), UTF-8 names, CRC-32. Original Amble code.
 * It runs unchanged in the browser, React Native and Node, so the Export menu can build an archive
 * on the client with no dependency. ZIP64 is not supported; the limits below keep every archive
 * inside the classic format.
 */

export interface ZipEntry {
  /** Forward-slash relative path such as `index.html` or `assets/images/asset-001.png`. */
  path: string;
  data: Uint8Array | string;
}

export const ZIP_MAX_ENTRIES = 4_000;
export const ZIP_MAX_TOTAL_BYTES = 256 * 1024 * 1024;

const encoder = new TextEncoder();

let table: Uint32Array | null = null;

function crcTable(): Uint32Array {
  if (table) return table;
  const next = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    next[index] = value >>> 0;
  }
  table = next;
  return next;
}

/** Standard CRC-32 (IEEE 802.3), the checksum ZIP stores for each entry. */
export function crc32(bytes: Uint8Array): number {
  const lookup = crcTable();
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) {
    crc = lookup[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function hasControlCharacter(value: string): boolean {
  return Array.from(value).some((character) => character.charCodeAt(0) <= 0x1f);
}

/** A path ZIP tools extract safely: relative, forward slashes, no `.` or `..` segments. */
export function safeZipPath(value: string): string {
  const path = value.replace(/\\/gu, "/");
  const segments = path.split("/");
  if (
    !path ||
    path.startsWith("/") ||
    /^[a-z]:/iu.test(path) ||
    segments.some((segment) => segment === "" || segment === "." || segment === "..") ||
    hasControlCharacter(path)
  ) {
    throw new Error(
      `LYRE_DESIGN_ZIP_PATH_INVALID: ${JSON.stringify(value)} is not a safe archive path.`,
    );
  }
  return path;
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/** Build a ZIP archive from entries. Throws `LYRE_DESIGN_ZIP_*` errors on unsafe or oversized input. */
export function createZip(entries: readonly ZipEntry[], options: { now?: Date } = {}): Uint8Array {
  if (entries.length === 0 || entries.length > ZIP_MAX_ENTRIES) {
    throw new Error(`LYRE_DESIGN_ZIP_LIMIT: An archive holds 1 to ${ZIP_MAX_ENTRIES} files.`);
  }
  const stamp = dosDateTime(options.now ?? new Date());
  const seen = new Set<string>();
  const prepared = entries.map((entry) => {
    const path = safeZipPath(entry.path);
    const key = path.toLowerCase();
    if (seen.has(key)) {
      throw new Error(
        `LYRE_DESIGN_ZIP_PATH_INVALID: Duplicate archive path ${JSON.stringify(path)}.`,
      );
    }
    seen.add(key);
    const data = typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data;
    return { name: encoder.encode(path), data, crc: crc32(data) };
  });

  let total = 22;
  for (const item of prepared) total += 30 + 46 + item.name.length * 2 + item.data.length;
  if (total > ZIP_MAX_TOTAL_BYTES) {
    throw new Error("LYRE_DESIGN_ZIP_LIMIT: The archive would be larger than 256 MiB.");
  }

  const output = new Uint8Array(total);
  const view = new DataView(output.buffer);
  let offset = 0;
  const offsets: number[] = [];

  for (const item of prepared) {
    offsets.push(offset);
    view.setUint32(offset, 0x04034b50, true);
    view.setUint16(offset + 4, 20, true); // version needed
    view.setUint16(offset + 6, 0x0800, true); // UTF-8 names
    view.setUint16(offset + 8, 0, true); // STORE
    view.setUint16(offset + 10, stamp.time, true);
    view.setUint16(offset + 12, stamp.date, true);
    view.setUint32(offset + 14, item.crc, true);
    view.setUint32(offset + 18, item.data.length, true);
    view.setUint32(offset + 22, item.data.length, true);
    view.setUint16(offset + 26, item.name.length, true);
    view.setUint16(offset + 28, 0, true); // extra length
    output.set(item.name, offset + 30);
    output.set(item.data, offset + 30 + item.name.length);
    offset += 30 + item.name.length + item.data.length;
  }

  const directoryStart = offset;
  prepared.forEach((item, index) => {
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true); // version made by
    view.setUint16(offset + 6, 20, true); // version needed
    view.setUint16(offset + 8, 0x0800, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, stamp.time, true);
    view.setUint16(offset + 14, stamp.date, true);
    view.setUint32(offset + 16, item.crc, true);
    view.setUint32(offset + 20, item.data.length, true);
    view.setUint32(offset + 24, item.data.length, true);
    view.setUint16(offset + 28, item.name.length, true);
    view.setUint16(offset + 30, 0, true); // extra
    view.setUint16(offset + 32, 0, true); // comment
    view.setUint16(offset + 34, 0, true); // disk number
    view.setUint16(offset + 36, 0, true); // internal attributes
    view.setUint32(offset + 38, 0, true); // external attributes
    view.setUint32(offset + 42, offsets[index], true);
    output.set(item.name, offset + 46);
    offset += 46 + item.name.length;
  });

  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, prepared.length, true);
  view.setUint16(offset + 10, prepared.length, true);
  view.setUint32(offset + 12, offset - directoryStart, true);
  view.setUint32(offset + 16, directoryStart, true);
  view.setUint16(offset + 20, 0, true);
  return output;
}
