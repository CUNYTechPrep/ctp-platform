// Avatar file validation. Pure, unit tested. The browser's declared type and the
// file name are never trusted: the type comes from the file's first bytes
// (magic numbers). Only PNG, JPEG and WebP pass. SVG, HTML and everything else
// fail, whatever they are called.

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

export type AvatarType = "image/png" | "image/jpeg" | "image/webp";

export const AVATAR_TYPES: Record<AvatarType, { extension: string }> = {
  "image/png": { extension: "png" },
  "image/jpeg": { extension: "jpg" },
  "image/webp": { extension: "webp" },
};

export type AvatarCheck =
  | { ok: true; contentType: AvatarType; extension: string; size: number }
  | { ok: false; code: "too_large" | "empty" | "unsupported_type"; message: string };

/** The image type from the magic bytes, or null when the bytes match none of the three. */
export function sniffAvatarType(bytes: Uint8Array): AvatarType | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  // WebP: "RIFF" <4-byte size> "WEBP"
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

/**
 * Checks a file's size and contents. `size` is the byte length; `bytes` is the
 * first part of the file (at least 12 bytes is enough to sniff). Size is checked
 * first, so an oversized file is refused before it is read in full.
 */
export function validateAvatar(input: { size: number; bytes: Uint8Array }): AvatarCheck {
  if (input.size === 0) {
    return { ok: false, code: "empty", message: "The file is empty. Choose a PNG, JPEG or WebP image." };
  }
  if (input.size > AVATAR_MAX_BYTES) {
    return { ok: false, code: "too_large", message: "The image is larger than 2 MB. Choose a smaller image." };
  }
  const type = sniffAvatarType(input.bytes);
  if (!type) {
    return {
      ok: false,
      code: "unsupported_type",
      message: "That file is not a PNG, JPEG or WebP image. Choose a different file.",
    };
  }
  return { ok: true, contentType: type, extension: AVATAR_TYPES[type].extension, size: input.size };
}
