import { describe, expect, it } from "vitest";

import { AVATAR_MAX_BYTES, sniffAvatarType, validateAvatar } from "./validate";
import { isAvatarKey, newAvatarKey, avatarSrc, avatarUrl } from "./keys";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const WEBP = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50]);
const TEXT = new TextEncoder().encode("hello, this is not an image");
const SVG = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
const HTML = new TextEncoder().encode("<!doctype html><script>alert(1)</script>");

describe("sniffAvatarType", () => {
  it("recognises PNG, JPEG and WebP by their magic bytes", () => {
    expect(sniffAvatarType(PNG)).toBe("image/png");
    expect(sniffAvatarType(JPEG)).toBe("image/jpeg");
    expect(sniffAvatarType(WEBP)).toBe("image/webp");
  });

  it("refuses text, SVG and HTML, whatever they are named", () => {
    expect(sniffAvatarType(TEXT)).toBeNull();
    expect(sniffAvatarType(SVG)).toBeNull();
    expect(sniffAvatarType(HTML)).toBeNull();
  });

  it("refuses a RIFF container that is not WebP (for example WAV)", () => {
    const wav = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20]);
    expect(sniffAvatarType(wav)).toBeNull();
  });

  it("refuses truncated headers", () => {
    expect(sniffAvatarType(PNG.slice(0, 4))).toBeNull();
    expect(sniffAvatarType(WEBP.slice(0, 10))).toBeNull();
  });
});

describe("validateAvatar", () => {
  it("accepts a real PNG and reports its type and extension", () => {
    const result = validateAvatar({ size: 1024, bytes: PNG });
    expect(result).toEqual({ ok: true, contentType: "image/png", extension: "png", size: 1024 });
  });

  it("uses the bytes, not the name: a text file is refused", () => {
    const result = validateAvatar({ size: TEXT.byteLength, bytes: TEXT });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("unsupported_type");
  });

  it("accepts a file exactly at the limit and refuses one byte over", () => {
    expect(validateAvatar({ size: AVATAR_MAX_BYTES, bytes: JPEG }).ok).toBe(true);
    const over = validateAvatar({ size: AVATAR_MAX_BYTES + 1, bytes: JPEG });
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.code).toBe("too_large");
  });

  it("refuses an empty file", () => {
    const result = validateAvatar({ size: 0, bytes: new Uint8Array() });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("empty");
  });

  it("checks size before contents, so a huge non-image is reported as too large", () => {
    const result = validateAvatar({ size: AVATAR_MAX_BYTES * 3, bytes: TEXT });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("too_large");
  });
});

describe("avatar keys", () => {
  const uuid = "3f2b8c1e-9a4d-4b7e-8c2a-1d5e6f7a8b9c";

  it("builds a key with the extension for the type", () => {
    expect(newAvatarKey("image/jpeg", uuid)).toBe(`${uuid}.jpg`);
    expect(newAvatarKey("image/png", uuid)).toBe(`${uuid}.png`);
  });

  it("accepts only keys this app produces", () => {
    expect(isAvatarKey(`${uuid}.webp`)).toBe(true);
    expect(isAvatarKey("../secret")).toBe(false);
    expect(isAvatarKey(`${uuid}.svg`)).toBe(false);
    expect(isAvatarKey(`${uuid.toUpperCase()}.png`)).toBe(false);
    expect(isAvatarKey(`${uuid}.png/../x`)).toBe(false);
  });

  it("builds the same-origin URL and falls back when there is no avatar", () => {
    expect(avatarUrl(`${uuid}.png`)).toBe(`/api/avatars/${uuid}.png`);
    expect(avatarSrc({ avatarKey: `${uuid}.png` }, "https://github.example/x.png")).toBe(`/api/avatars/${uuid}.png`);
    expect(avatarSrc({ avatarKey: null }, "https://github.example/x.png")).toBe("https://github.example/x.png");
    expect(avatarSrc(null)).toBeNull();
    expect(avatarSrc({ avatarKey: "../bad" }, null)).toBeNull();
  });
});
