// The avatar store for the current request: the AVATARS R2 binding in the Worker
// or the bindings of the local Node runtime. Null when the binding is missing
// (route handlers answer 503).

import { readRuntimeEnv } from "../env";
import { r2AvatarStore, type AvatarStore } from "./store";

export async function avatarStoreFromEnv(): Promise<AvatarStore | null> {
  const env = await readRuntimeEnv();
  const bucket = env.AVATARS;
  if (!bucket || typeof bucket !== "object") return null;
  return r2AvatarStore(bucket as R2Bucket);
}
