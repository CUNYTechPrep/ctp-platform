import { describe, expect, it } from "vitest";

import { ICC, JPEG, jpegWithNotes, movingWebp, PLACE, PNG, pngWithNotes, WEBP, webpWithNotes, text } from "./sample-pictures";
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
    // The last byte of a WebP can be padding, which it reads fine without.
    for (let length = 12; length < clean.length - 1; length += 1) expect(stripPicture(clean.slice(0, length), type)).toBeNull();
  });
});

it("takes notes out of places where only a picture made by hand has them", () => {
  const jpeg = [...JPEG];
  // A small copy of the picture in the JFIF part, and a kind of part that nothing uses.
  const copy = [0xff, 0xe0, 0, 16 + 3 + PLACE.length, ...jpeg.slice(6, 18), 1, 1, 9, 9, 9, ...text(PLACE)];
  const unknown = [0xff, 0xf0, 0, 2 + PLACE.length, ...text(PLACE)];
  expect(stripPicture(Uint8Array.from([0xff, 0xd8, ...copy, ...unknown, ...jpeg.slice(20)]), "image/jpeg")).toEqual(JPEG);
  expect(stripPicture(movingWebp(PLACE), "image/webp")).toEqual(movingWebp(null));
});

it("reads on past an extra FF in a JPEG's own bytes", () => {
  const at = JPEG.lastIndexOf(0xd0) - 1;
  const bytes = Uint8Array.from([...JPEG.slice(0, at), 0xff, ...JPEG.slice(at)]);
  expect(stripPicture(bytes, "image/jpeg")).toEqual(bytes);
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
