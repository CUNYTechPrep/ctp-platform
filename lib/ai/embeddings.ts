// Text embeddings with Workers AI, stored and searched in Vectorize (docs/ai.md).
//
//   const ai = await getAi();
//   const [vector] = await embedTexts(ai, ["Wants help with system design and interviews."]);
//   await upsertVectors(await getVectorIndex(), [{ id: profile.id, values: vector, namespace: "mentor_profiles" }]);
//
// The model is BGE base (768 dimensions, cosine). The Vectorize indexes are
// created with the same dimensions and metric; a different model needs a new
// index.

import { looksPersonal } from "../analytics/personal-fields";
import type { AiBinding, VectorIndexBinding, VectorMatch, VectorMetadata, VectorRecord } from "./runtime";

export const EMBEDDING_MODEL = "@cf/baai/bge-base-en-v1.5";
export const EMBEDDING_DIMENSIONS = 768;
/** Workers AI takes up to 100 texts per embedding call. */
const BATCH = 100;
const NAMESPACE = /^[a-z][a-z0-9_]{0,62}$/;

/** Embeds texts in batches of 100. Returns one 768-number vector per text, in order. */
export async function embedTexts(ai: AiBinding, texts: readonly string[]): Promise<number[][]> {
  const vectors: number[][] = [];
  for (let i = 0; i < texts.length; i += BATCH) {
    const result = (await ai.run(EMBEDDING_MODEL, { text: texts.slice(i, i + BATCH) })) as { data?: unknown };
    const data = result.data;
    if (!Array.isArray(data) || data.length !== Math.min(BATCH, texts.length - i)) {
      throw new Error(`${EMBEDDING_MODEL} returned an unexpected result.`);
    }
    for (const vector of data) {
      if (!Array.isArray(vector) || vector.length !== EMBEDDING_DIMENSIONS) {
        throw new Error(`${EMBEDDING_MODEL} returned a vector that is not ${EMBEDDING_DIMENSIONS} long.`);
      }
      vectors.push(vector as number[]);
    }
  }
  return vectors;
}

/**
 * Checks a vector record before it is stored: a snake_case namespace, the
 * model's length, and metadata with no personal keys. Vectorize metadata is
 * returned with every match, so it must be safe to show.
 */
export function problemsWithVector(record: VectorRecord): string[] {
  const problems: string[] = [];
  if (!record.id || record.id.length > 64) problems.push("id must be 1 to 64 characters");
  if (record.values.length !== EMBEDDING_DIMENSIONS) problems.push(`values must have ${EMBEDDING_DIMENSIONS} numbers`);
  if (record.namespace !== undefined && !NAMESPACE.test(record.namespace)) problems.push("namespace must be snake_case");
  const personal = Object.keys(record.metadata ?? {}).filter(looksPersonal);
  if (personal.length) problems.push(`metadata looks personal: ${personal.join(", ")}`);
  return problems;
}

export async function upsertVectors(index: VectorIndexBinding, records: readonly VectorRecord[]): Promise<void> {
  for (const record of records) {
    const problems = problemsWithVector(record);
    if (problems.length) throw new Error(`Vector ${record.id}: ${problems.join("; ")}.`);
  }
  for (let i = 0; i < records.length; i += 1000) {
    await index.upsert(records.slice(i, i + 1000));
  }
}

export async function queryNearest(
  index: VectorIndexBinding,
  vector: number[],
  options: { topK?: number; namespace?: string; filter?: Record<string, unknown> } = {},
): Promise<VectorMatch[]> {
  const result = await index.query(vector, {
    topK: options.topK ?? 10,
    namespace: options.namespace,
    filter: options.filter,
    returnMetadata: "indexed",
  });
  return result.matches;
}

export type { VectorMetadata };
