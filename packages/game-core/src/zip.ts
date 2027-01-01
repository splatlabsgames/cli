/**
 * Reads a zip that may come from anyone. Its list of files is read first, and
 * a file is unpacked only when it is asked for, and never past the size the
 * list gives it: a small zip can't be made to fill the memory, or to keep
 * the computer busy.
 */
import { Inflate } from "fflate";

import { textIn } from "./utf8";

/** A file in a zip, or a folder (its name ends with "/"), not unpacked yet. */
export type Packed = {
  name: string;
  /** How big it says it is, unpacked. */
  size: number;
  /** What is in it. It throws when the zip is broken there. */
  read(): Uint8Array;
};

const broken = () => new Error("The zip is broken.");
/** How many packed bytes are unpacked in one go. */
const STEP = 1 << 14;

/** The files a zip lists, in its order. It throws when it isn't a zip. */
export function listZip(zip: Uint8Array): Packed[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const u16 = (at: number) => view.getUint16(at, true);
  const u32 = (at: number) => view.getUint32(at, true);
  // The list is at the end, and the zip's last lines say where. A remark may
  // come after them.
  let end = zip.length - 22;
  const first = Math.max(0, end - 0xffff);
  while (end >= first && u32(end) !== 0x06054b50) end -= 1;
  if (end < first || end < 0) throw broken();
  const count = u16(end + 10);
  let at = u32(end + 16);
  // (A zip with more than this is written another way, and is far past what
  // a game can be.)
  if (count === 0xffff || at === 0xffffffff) throw broken();
  const files: Packed[] = [];
  for (let each = 0; each < count; each += 1) {
    if (at + 46 > zip.length || u32(at) !== 0x02014b50) throw broken();
    const flags = u16(at + 8);
    const method = u16(at + 10);
    const packed = u32(at + 20);
    const size = u32(at + 24);
    const named = u16(at + 28);
    const header = u32(at + 42);
    const letters = zip.subarray(at + 46, at + 46 + named);
    const name =
      textIn(letters) ??
      // An old zip's names, a byte a letter.
      Array.from(letters, (byte) => String.fromCharCode(byte)).join("");
    at += 46 + named + u16(at + 30) + u16(at + 32);
    // Locked with a password, or packed in a way that isn't read here.
    if (flags & 1 || (method !== 0 && method !== 8)) throw broken();
    if (packed === 0xffffffff || size === 0xffffffff) throw broken();
    files.push({
      name,
      size,
      read() {
        if (header + 30 > zip.length || u32(header) !== 0x04034b50)
          throw broken();
        const start = header + 30 + u16(header + 26) + u16(header + 28);
        if (start + packed > zip.length) throw broken();
        const data = zip.subarray(start, start + packed);
        if (method === 0) {
          if (packed !== size) throw broken();
          return data;
        }
        const whole = new Uint8Array(size);
        let written = 0;
        const unpacker = new Inflate((chunk) => {
          if (written + chunk.length > size) throw broken();
          whole.set(chunk, written);
          written += chunk.length;
        });
        // A little at a time: what comes out of one push is held whole, and
        // a few packed bytes can be a thousand times as many unpacked.
        for (let from = 0; from === 0 || from < data.length; from += STEP)
          unpacker.push(
            data.subarray(from, from + STEP),
            from + STEP >= data.length,
          );
        if (written !== size) throw broken();
        return whole;
      },
    });
  }
  return files;
}
