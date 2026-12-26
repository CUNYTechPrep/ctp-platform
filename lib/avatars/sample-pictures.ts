// Tiny whole pictures for tests, put together by hand so each part can be seen.

export const text = (value: string) => [...value].map((letter) => letter.charCodeAt(0));
export const PLACE = "40.7282N 73.7949W";

/** An Exif block with a place in it, and which way up. */
export const exif = (turn: number, order: "II" | "MM" = "MM") => {
  const two = (n: number) => (order === "MM" ? [n >> 8, n & 255] : [n & 255, n >> 8]);
  const four = (n: number) => (order === "MM" ? [0, 0, ...two(n)] : [...two(n), 0, 0]);
  return [...text(order), ...two(42), ...four(8), ...two(2), ...two(0x010f), ...two(2), ...four(PLACE.length), ...four(38), ...two(0x0112), ...two(3), ...four(1), ...two(turn), 0, 0, ...four(0), ...text(PLACE)];
};

const segment = (marker: number, body: number[]) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
const JFIF = segment(0xe0, [...text("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
/** FF00 and the FFD0 are part of the picture's own bytes. */
const SCAN = [...segment(0xda, [1, 1, 0, 0, 63, 0]), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56];
const jpegWith = (notes: number[]) => Uint8Array.from([0xff, 0xd8, ...JFIF, ...notes, ...segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]), ...SCAN, ...segment(0xc4, [0]), ...SCAN, 0xff, 0xd9]);
export const JPEG = jpegWith([]);
export const ICC = segment(0xe2, [...text("ICC_PROFILE\0"), 1, 1, 7, 7]);
export const jpegWithNotes = (turn: number) =>
  Uint8Array.from([
    ...jpegWith([...segment(0xe1, [...text("Exif\0\0"), ...exif(turn)]), ...segment(0xe1, text(`http://ns.adobe.com/xap/1.0/\0${PLACE}`)), ...ICC, ...segment(0xed, text(PLACE)), ...segment(0xfe, text(PLACE))]),
    // A second picture behind the first one.
    ...jpegWith(segment(0xe1, [...text("Exif\0\0"), ...exif(1)])),
  ]);

const chunk = (name: string, body: number[]) => [0, 0, body.length >> 8, body.length & 255, ...text(name), ...body, 1, 2, 3, 4];
const pngWith = (notes: number[]) => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]), ...notes, ...chunk("IDAT", [9, 9]), ...chunk("IEND", [])]);
export const PNG = pngWith([]);
export const pngWithNotes = (turn: number) => Uint8Array.from([...pngWith([...chunk("eXIf", exif(turn)), ...chunk("tEXt", text(`Place\0${PLACE}`)), ...chunk("iTXt", text(PLACE)), ...chunk("zzZz", text(PLACE))]), ...text(PLACE)]);

const riff = (name: string, body: number[]) => [...text(name), body.length & 255, body.length >> 8, 0, 0, ...body, ...(body.length % 2 ? [0] : [])];
const webpWith = (flags: number, notes: number[]) => {
  const all = [...text("WEBP"), ...riff("VP8X", [flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]), ...riff("VP8 ", [5, 6, 7]), ...notes];
  return Uint8Array.from([...text("RIFF"), all.length & 255, all.length >> 8, 0, 0, ...all]);
};
export const WEBP = webpWith(0x10, []);
export const webpWithNotes = (turn: number) => Uint8Array.from([...webpWith(0x1c, [...riff("EXIF", exif(turn, "II")), ...riff("XMP ", text(PLACE)), ...riff("junk", text(PLACE))]), ...text(PLACE)]);
/** A moving picture with one frame, and maybe a note inside that frame. */
export const movingWebp = (note: string | null) => {
  const frame = [...Array<number>(16).fill(3), ...riff("ALPH", [1]), ...(note ? riff("EXIF", text(note)) : []), ...riff("VP8 ", [5, 6, 7])];
  const all = [...text("WEBP"), ...riff("VP8X", [0x12, 0, 0, 0, 0, 0, 0, 0, 0, 0]), ...riff("ANIM", [0, 0, 0, 0, 0, 0]), ...riff("ANMF", frame)];
  return Uint8Array.from([...text("RIFF"), all.length & 255, all.length >> 8, 0, 0, ...all]);
};
