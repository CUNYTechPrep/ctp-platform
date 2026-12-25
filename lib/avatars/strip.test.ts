import { describe, expect, it } from "vitest";

import { ICC, JPEG, jpegWithNotes, PLACE, PNG, pngWithNotes, WEBP, webpWithNotes } from "./sample-pictures";
import { stripPicture } from "./strip";

const read = (bytes: Uint8Array | null) => String.fromCharCode(...bytes!);
const KINDS = [
  ["image/jpeg", JPEG, jpegWithNotes],
  ["image/png", PNG, pngWithNotes],
  ["image/webp", WEBP, webpWithNotes],
] as const;

describe.each(KINDS)("stripPicture for %s", (type, clean, withNotes) => {
  it("takes the place out, wherever it is", () => {
    expect(read(withNotes(1))).toContain(PLACE);
    expect(read(stripPicture(withNotes(1), type))).not.toContain(PLACE);
    expect(read(stripPicture(withNotes(6), type))).not.toContain(PLACE);
  });

  it("leaves a picture without notes as it was, byte for byte", () => {
    expect(stripPicture(clean, type)).toEqual(clean);
  });

  it("keeps which way up it goes, and only when it's turned", () => {
    const mark = read(Uint8Array.from([0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0]));
    expect(read(stripPicture(withNotes(6), type))).toContain(mark);
    expect(read(stripPicture(withNotes(1), type))).not.toMatch(/exif/i);
    // Doing it again changes nothing.
    const once = stripPicture(withNotes(6), type)!;
    expect(stripPicture(once, type)).toEqual(once);
  });

  it("can't vouch for a file that stops halfway", () => {
    for (let length = 12; length < 40; length += 1) expect(stripPicture(clean.slice(0, length), type)).toBeNull();
  });
});

it("keeps a JPEG's colours", () => {
  const bytes = stripPicture(jpegWithNotes(1), "image/jpeg");
  expect(read(bytes)).toContain(read(Uint8Array.from(ICC)));
});

it("leaves a WebP's header true: no notes, and the right size", () => {
  const bytes = stripPicture(webpWithNotes(1), "image/webp")!;
  expect(bytes[20]).toBe(0x10);
  expect(new DataView(bytes.buffer).getUint32(4, true)).toBe(bytes.length - 8);
});
