import { describe, expect, it } from "vitest";

import { readBodyLimited } from "./body";

function streamingRequest(chunks: Uint8Array[], headers: Record<string, string> = {}): Request {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  return new Request("https://example.test/upload", { method: "POST", body: stream, duplex: "half", headers } as RequestInit);
}

describe("readBodyLimited", () => {
  it("returns the whole body when it is within the limit, with no Content-Length header", async () => {
    const request = streamingRequest([new Uint8Array([1, 2]), new Uint8Array([3])]);
    expect(Array.from((await readBodyLimited(request, 10)) ?? [])).toEqual([1, 2, 3]);
  });

  it("returns null when a body without a length header goes past the limit", async () => {
    const request = streamingRequest([new Uint8Array(6), new Uint8Array(6)]);
    expect(await readBodyLimited(request, 10)).toBeNull();
  });

  it("returns null when the declared length is already over the limit", async () => {
    const request = streamingRequest([new Uint8Array(1)], { "content-length": "999" });
    expect(await readBodyLimited(request, 10)).toBeNull();
  });

  it("accepts a body exactly at the limit", async () => {
    const request = streamingRequest([new Uint8Array(10)]);
    expect((await readBodyLimited(request, 10))?.byteLength).toBe(10);
  });

  it("returns empty bytes for a request with no body", async () => {
    const request = new Request("https://example.test/upload", { method: "POST" });
    expect((await readBodyLimited(request, 10))?.byteLength).toBe(0);
  });
});
