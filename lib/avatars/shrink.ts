// Makes a picture smaller in the browser, before it is sent. The server still checks what arrives.

import { AVATAR_MAX_BYTES } from "./validate";

/** Far more than the largest place that shows it. */
const LONGEST_SIDE = 1024;

/** Never larger than it was. */
export function fitted(width: number, height: number, longest = LONGEST_SIDE) {
  const scale = Math.min(1, longest / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** A smaller JPEG of a picture, the right way up. Null when this browser can't make one. */
export async function shrinkPicture(file: File): Promise<File | null> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const canvas = document.createElement("canvas");
    Object.assign(canvas, fitted(bitmap.width, bitmap.height));
    const context = canvas.getContext("2d")!;
    // A JPEG can't be see-through, and would be black there.
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob && blob.size <= AVATAR_MAX_BYTES ? new File([blob], `${file.name.replace(/\.[^.]*$/, "")}.jpg`, { type: "image/jpeg" }) : null;
  } catch {
    return null;
  }
}
