// Workers AI and Vectorize bindings (docs/ai.md).
//
// Both are bound only in the staging and production environments
// (wrangler.jsonc). Locally and in CI they are missing, so code must handle
// that: getAi() and getVectorIndex() throw AiUnavailableError with a clear
// message, and aiAvailable() lets a page show a fallback instead.
//
// The types here are the small part of each binding this code uses, so tests
// can pass fakes. The real bindings (Ai, VectorizeIndex) satisfy them.

import { readRuntimeEnv, type RuntimeEnv } from "../env";

export type AiBinding = {
  run(model: string, input: { text: string[] }): Promise<unknown>;
};

export type VectorMetadata = Record<string, string | number | boolean | string[]>;

export type VectorRecord = { id: string; values: number[]; namespace?: string; metadata?: VectorMetadata };

export type VectorMatch = { id: string; score: number; metadata?: VectorMetadata };

export type VectorIndexBinding = {
  upsert(vectors: VectorRecord[]): Promise<unknown>;
  query(
    vector: number[],
    options: { topK: number; namespace?: string; filter?: Record<string, unknown>; returnMetadata?: "none" | "indexed" | "all" },
  ): Promise<{ matches: VectorMatch[] }>;
  deleteByIds(ids: string[]): Promise<unknown>;
};

export class AiUnavailableError extends Error {
  constructor(binding: "AI" | "VECTORIZE") {
    super(
      `${binding === "AI" ? "Workers AI" : "Vectorize"} is not bound here. It runs on staging, previews and production only (docs/ai.md).`,
    );
    this.name = "AiUnavailableError";
  }
}

function hasRun(value: unknown): value is AiBinding {
  return typeof value === "object" && value !== null && typeof (value as { run?: unknown }).run === "function";
}

function hasQuery(value: unknown): value is VectorIndexBinding {
  return typeof value === "object" && value !== null && typeof (value as { query?: unknown }).query === "function";
}

export async function getAi(env?: RuntimeEnv): Promise<AiBinding> {
  const binding = (env ?? (await readRuntimeEnv())).AI;
  if (!hasRun(binding)) throw new AiUnavailableError("AI");
  return binding;
}

export async function getVectorIndex(env?: RuntimeEnv): Promise<VectorIndexBinding> {
  const binding = (env ?? (await readRuntimeEnv())).VECTORIZE;
  if (!hasQuery(binding)) throw new AiUnavailableError("VECTORIZE");
  return binding;
}

/** True when both bindings exist, so a page can choose a fallback before calling them. */
export async function aiAvailable(env?: RuntimeEnv): Promise<boolean> {
  const resolved = env ?? (await readRuntimeEnv());
  return hasRun(resolved.AI) && hasQuery(resolved.VECTORIZE);
}
