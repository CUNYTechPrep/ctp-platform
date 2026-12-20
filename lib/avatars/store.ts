// Object storage for avatars: the AVATARS R2 binding in the Worker. Kept behind
// a small interface so tests can use the in-memory store. Errors from R2 are
// not wrapped with object contents or keys; callers log nothing sensitive.

export type StoredObject = { body: ReadableStream | ArrayBuffer; contentType: string; size: number; etag: string };

export interface AvatarStore {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
  delete(key: string): Promise<void>;
}

/** R2 adapter. Only put, get and delete are used. */
export function r2AvatarStore(bucket: R2Bucket): AvatarStore {
  return {
    async put(key, bytes, contentType) {
      await bucket.put(key, bytes, { httpMetadata: { contentType } });
    },
    async get(key) {
      const object = await bucket.get(key);
      if (!object) return null;
      return {
        body: object.body,
        contentType: object.httpMetadata?.contentType ?? "application/octet-stream",
        size: object.size,
        etag: object.httpEtag,
      };
    },
    async delete(key) {
      await bucket.delete(key);
    },
  };
}

/** In-memory store for tests. */
export function memoryAvatarStore(): AvatarStore & { keys(): string[] } {
  const objects = new Map<string, { bytes: Uint8Array; contentType: string }>();
  return {
    async put(key, bytes, contentType) {
      objects.set(key, { bytes, contentType });
    },
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      return {
        body: object.bytes.slice().buffer,
        contentType: object.contentType,
        size: object.bytes.byteLength,
        etag: `"${object.bytes.byteLength}"`,
      };
    },
    async delete(key) {
      objects.delete(key);
    },
    keys() {
      return [...objects.keys()];
    },
  };
}
