// Reads the files out of a .tar.gz, the way GitHub sends a repo. Only names and text, and nothing is written anywhere.

const BLOCK = 512;

export class TooBig extends Error {}

/** Unpacked, and stopped at `max` bytes, because a small file can unpack to an endless one. */
async function unzip(body: ReadableStream<Uint8Array>, max: number): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = body.pipeThrough(new DecompressionStream("gzip") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new TooBig();
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

/** Each file by its path, without the one folder that GitHub puts around everything. Links are left out. */
export async function readTarball(body: ReadableStream<Uint8Array>, max: number): Promise<Map<string, Uint8Array>> {
  const bytes = await unzip(body, max);
  const decoder = new TextDecoder();
  const text = (from: number, length: number) => decoder.decode(bytes.subarray(from, from + length)).replace(/\0[\s\S]*$/, "");
  const files = new Map<string, Uint8Array>();
  let longPath: string | null = null;
  for (let at = 0; at + BLOCK <= bytes.length && bytes[at] !== 0; ) {
    const size = Number.parseInt(text(at + 124, 12).trim(), 8);
    if (!Number.isSafeInteger(size) || size < 0 || at + BLOCK + size > bytes.length) throw new Error("not a tar file");
    const type = String.fromCharCode(bytes[at + 156]!);
    const start = at + BLOCK;
    const prefix = text(at + 345, 155);
    // "x" says the path of the next file when it's too long for its own header.
    if (type === "x") longPath = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(decoder.decode(bytes.subarray(start, start + size)))?.[1] ?? null;
    else if (type !== "g") {
      const path = longPath ?? `${prefix ? `${prefix}/` : ""}${text(at, 100)}`;
      longPath = null;
      if (type === "0" || type === "\0") files.set(path.slice(path.indexOf("/") + 1), bytes.subarray(start, start + size));
    }
    at = start + Math.ceil(size / BLOCK) * BLOCK;
  }
  return files;
}
