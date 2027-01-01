/**
 * What the addon package needs of a browser and the engine doesn't have.
 * Only what is used here: UTF-8, and a decoder that refuses bad bytes.
 */
type Coders = { TextEncoder?: unknown; TextDecoder?: unknown };

const BASE64 =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** The bytes in base64 text, as Go writes them. */
export function bytesOf(base64: string): Uint8Array {
  const text = base64.replace(/=+$/, "");
  const bytes = new Uint8Array(Math.floor((text.length * 3) / 4));
  let bits = 0;
  let held = 0;
  let at = 0;
  for (const letter of text) {
    held = ((held << 6) | BASE64.indexOf(letter)) & 0xffff;
    bits += 6;
    if (bits < 8) continue;
    bits -= 8;
    bytes[at++] = (held >> bits) & 0xff;
  }
  return bytes;
}

/** As the browser's. The text must be whole: Go sends no half letters. */
export class Encoder {
  encode(text: string): Uint8Array {
    const written = encodeURIComponent(text);
    const bytes = new Uint8Array(written.length);
    let size = 0;
    for (let at = 0; at < written.length; at++) {
      if (written[at] === "%") {
        bytes[size++] = parseInt(written.slice(at + 1, at + 3), 16);
        at += 2;
      } else bytes[size++] = written.charCodeAt(at);
    }
    return bytes.slice(0, size);
  }
}

/** As the browser's with `fatal`: it throws when the bytes aren't UTF-8. */
export class Decoder {
  decode(bytes: Uint8Array): string {
    let written = "";
    for (const byte of bytes)
      written += `%${byte < 16 ? "0" : ""}${byte.toString(16)}`;
    return decodeURIComponent(written).replace(/^\ufeff/, "");
  }
}

/** Puts them where the package looks, in an engine without its own. */
export function addCoders(to: object) {
  const coders = to as Coders;
  coders.TextEncoder ??= Encoder;
  coders.TextDecoder ??= Decoder;
}
