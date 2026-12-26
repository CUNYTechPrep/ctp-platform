// Takes everything out of a picture that isn't the picture: where and when it was
// taken, the camera, captions, thumbnails. A phone writes the place into every
// photo, and anyone who may see the profile can download the file. The picture
// itself isn't touched or saved again. Only parts on a list stay, so a kind of
// note we don't know goes too. Pure, unit tested.

import type { AvatarType } from "./validate";

const ascii = (bytes: Uint8Array, at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/**
 * Which way up the picture goes, 2 to 8, or null when it's fine as it is. It's in
 * the same block as the place, and without it a phone's photo lies on its side.
 */
function turnIn(exif: Uint8Array): number | null {
  const start = ascii(exif, 0, 6) === "Exif\0\0" ? 6 : 0;
  const tiff = exif.subarray(start);
  if (tiff.length < 14) return null;
  const order = ascii(tiff, 0, 2);
  if (order !== "II" && order !== "MM") return null;
  const little = order === "II";
  const view = viewOf(tiff);
  const first = view.getUint32(4, little);
  if (first + 2 > tiff.length) return null;
  const count = view.getUint16(first, little);
  for (let i = 0; i < count; i += 1) {
    const entry = first + 2 + i * 12;
    if (entry + 12 > tiff.length) return null;
    if (view.getUint16(entry, little) !== 0x0112) continue;
    const turn = view.getUint16(entry + 8, little);
    return turn >= 2 && turn <= 8 ? turn : null;
  }
  return null;
}

/** An Exif block that says which way up, and nothing else. */
const onlyTurn = (turn: number) => Uint8Array.from([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, turn, 0, 0, 0, 0, 0, 0, 0]);
const EXIF_MARK = Uint8Array.from([0x45, 0x78, 0x69, 0x66, 0, 0]);

/** JFIF says how dense the dots are, and can carry a small copy of the picture, maybe from before it was cropped. This is one without the copy. */
function onlyJfif(body: Uint8Array): Uint8Array | null {
  if (body.length < 14) return null;
  const kept = Uint8Array.from([0xff, 0xe0, 0, 16, ...body.subarray(0, 14)]);
  kept.set([0, 0], 16);
  return kept;
}

/** The parts that draw a JPEG: its frames, tables, line count and restarts. */
const JPEG_KEPT = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcc, 0xcd, 0xce, 0xcf, 0xdb, 0xdc, 0xdd]);

function stripJpeg(bytes: Uint8Array): Uint8Array | null {
  const parts = [bytes.subarray(0, 2)];
  let at = 2;
  let turned = false;
  let picture = false;
  let ended = false;
  while (at < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    // Any number of FF can come before a marker.
    while (bytes[at + 1] === 0xff) at += 1;
    const marker = bytes[at + 1];
    if (marker === undefined) break;
    // The end. A phone can put a second photo or a video after it, with a place of its own.
    if (marker === 0xd9) {
      ended = true;
      break;
    }
    if (at + 4 > bytes.length) return null;
    const length = (bytes[at + 2]! << 8) | bytes[at + 3]!;
    let end = at + 2 + length;
    if (length < 2 || end > bytes.length) return null;
    const body = bytes.subarray(at + 4, end);
    if (marker === 0xda) {
      picture = true;
      // The picture's own bytes go on until the next real marker. FF00 and D0 to D7 are part of them, and so is an FF before another FF.
      while (end < bytes.length && !(bytes[end] === 0xff && bytes[end + 1] !== 0 && bytes[end + 1] !== 0xff && !(bytes[end + 1]! >= 0xd0 && bytes[end + 1]! <= 0xd7))) end += 1;
      parts.push(bytes.subarray(at, end));
    } else if (marker === 0xe1 && ascii(body, 0, 6) === "Exif\0\0") {
      const turn = turned ? null : turnIn(body);
      if (turn) {
        turned = true;
        const kept = join([EXIF_MARK, onlyTurn(turn)]);
        parts.push(Uint8Array.from([0xff, 0xe1, 0, kept.length + 2]), kept);
      }
    } else if (marker === 0xe0 && ascii(body, 0, 5) === "JFIF\0") {
      const kept = onlyJfif(body);
      if (kept) parts.push(kept);
    } else {
      // The colours and Adobe's note on them change how it looks. The other notes don't.
      const looks = JPEG_KEPT.has(marker) || (marker === 0xe2 && ascii(body, 0, 12) === "ICC_PROFILE\0") || (marker === 0xee && ascii(body, 0, 5) === "Adobe");
      if (looks) parts.push(bytes.subarray(at, end));
    }
    at = end;
  }
  return picture && ended ? join([...parts, Uint8Array.from([0xff, 0xd9])]) : null;
}

const PNG_KEPT = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "cICP", "sBIT", "bKGD", "pHYs", "acTL", "fcTL", "fdAT"]);

function crc32(bytes: Uint8Array): number {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

function pngChunk(name: string, body: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(body.length + 12);
  const view = viewOf(chunk);
  view.setUint32(0, body.length);
  chunk.set([...name].map((letter) => letter.charCodeAt(0)), 4);
  chunk.set(body, 8);
  view.setUint32(body.length + 8, crc32(chunk.subarray(4, body.length + 8)));
  return chunk;
}

function stripPng(bytes: Uint8Array): Uint8Array | null {
  const parts = [bytes.subarray(0, 8)];
  const view = viewOf(bytes);
  let picture = false;
  for (let at = 8; at + 12 <= bytes.length; ) {
    const length = view.getUint32(at);
    const name = ascii(bytes, at + 4, 4);
    const end = at + 12 + length;
    if (end > bytes.length) return null;
    if (name === "IDAT") picture = true;
    if (PNG_KEPT.has(name)) parts.push(bytes.subarray(at, end));
    const turn = name === "eXIf" ? turnIn(bytes.subarray(at + 8, end - 4)) : null;
    if (turn) parts.push(pngChunk("eXIf", onlyTurn(turn)));
    if (name === "IEND") return picture ? join(parts) : null;
    at = end;
  }
  return null;
}

const WEBP_KEPT = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF", "ICCP"]);
const WEBP_HAS_EXIF = 0x08;
const WEBP_HAS_XMP = 0x04;
/** Where a frame's size, place and time end, and its own parts begin. */
const FRAME_START = 16;
const FRAME_KEPT = new Set(["VP8 ", "VP8L", "ALPH"]);

function webpChunk(name: string, body: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(8 + body.length + (body.length % 2));
  chunk.set([...name].map((letter) => letter.charCodeAt(0)));
  viewOf(chunk).setUint32(4, body.length, true);
  chunk.set(body, 8);
  return chunk;
}

/** One frame of a moving picture, which has parts of its own. */
function stripFrame(frame: Uint8Array): Uint8Array | null {
  const parts = [frame.subarray(0, FRAME_START)];
  const view = viewOf(frame);
  let picture = false;
  for (let at = FRAME_START; at + 8 <= frame.length; ) {
    const name = ascii(frame, at, 4);
    const length = view.getUint32(at + 4, true);
    const end = at + 8 + length;
    if (end > frame.length) return null;
    if (name === "VP8 " || name === "VP8L") picture = true;
    if (FRAME_KEPT.has(name)) parts.push(webpChunk(name, frame.subarray(at + 8, end)));
    at = end + (length % 2);
  }
  return picture ? join(parts) : null;
}

function stripWebp(bytes: Uint8Array): Uint8Array | null {
  const parts: Uint8Array[] = [];
  const view = viewOf(bytes);
  // Whatever comes after the size it gives itself isn't part of it.
  const all = Math.min(bytes.length, 8 + view.getUint32(4, true));
  let header: Uint8Array | null = null;
  let picture = false;
  let turned = false;
  for (let at = 12; at + 8 <= all; ) {
    const name = ascii(bytes, at, 4);
    const length = view.getUint32(at + 4, true);
    const end = at + 8 + length;
    if (end > all) return null;
    if (name === "VP8 " || name === "VP8L" || name === "ANMF") picture = true;
    if (WEBP_KEPT.has(name)) {
      const body = name === "ANMF" ? stripFrame(bytes.subarray(at + 8, end)) : bytes.subarray(at + 8, end);
      if (!body) return null;
      const chunk = webpChunk(name, body);
      parts.push(chunk);
      if (name === "VP8X") header = chunk;
    }
    const turn = name === "EXIF" && header && !turned ? turnIn(bytes.subarray(at + 8, end)) : null;
    if (turn) {
      turned = true;
      const body = onlyTurn(turn);
      parts.push(Uint8Array.from([0x45, 0x58, 0x49, 0x46, body.length, 0, 0, 0]), body);
    }
    at = end + (length % 2);
  }
  if (!picture) return null;
  // The header says which notes there are.
  if (header) header[8] = (header[8]! & ~(WEBP_HAS_EXIF | WEBP_HAS_XMP)) | (turned ? WEBP_HAS_EXIF : 0);
  const out = join([bytes.subarray(0, 12), ...parts]);
  viewOf(out).setUint32(4, out.length - 8, true);
  return out;
}

/** The same picture without its notes, or null when the file can't be read to the end. Then it shouldn't be kept, because we don't know what is in it. */
export function stripPicture(bytes: Uint8Array, type: AvatarType): Uint8Array | null {
  if (type === "image/jpeg") return stripJpeg(bytes);
  return type === "image/png" ? stripPng(bytes) : stripWebp(bytes);
}
