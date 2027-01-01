/**
 * Text to bytes and back, as UTF-8. It uses what a browser or Node has, and
 * where there is neither (the engine in the splat command) the coders of
 * web.ts.
 */
import { Decoder, Encoder } from "./web";

type Coders = {
  TextDecoder?: new (
    label: string,
    options: { fatal: boolean },
  ) => { decode(bytes: Uint8Array): string };
  TextEncoder?: new () => { encode(text: string): Uint8Array };
};

const here = globalThis as Coders;

/** The text these bytes are, without a mark at its start. Undefined: it isn't UTF-8. */
export function textIn(bytes: Uint8Array): string | undefined {
  try {
    const text = here.TextDecoder
      ? new here.TextDecoder("utf-8", { fatal: true }).decode(bytes)
      : new Decoder().decode(bytes);
    return text.replace(/^\ufeff/, "");
  } catch {
    return undefined;
  }
}

export const bytesIn = (text: string): Uint8Array =>
  here.TextEncoder
    ? new here.TextEncoder().encode(text)
    : new Encoder().encode(text);

/** How many bytes some text is, without making them. */
export function sizeOf(text: string): number {
  let size = 0;
  for (const letter of text) {
    const code = letter.codePointAt(0)!;
    size += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return size;
}

/** Whether every letter is whole: what Go calls valid UTF-8. */
export const isWhole = (text: string) =>
  !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(
    text,
  );
