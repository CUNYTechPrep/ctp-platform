import { describe, expect, it } from "vitest";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, embedTexts, problemsWithVector, queryNearest, upsertVectors } from "./embeddings";
import { AiUnavailableError, aiAvailable, getAi, getVectorIndex, type AiBinding, type VectorIndexBinding } from "./runtime";
import { centre, cosineSimilarity, meanVector, similarityMatrix } from "./vectors";

const vector = (fill: number) => Array.from({ length: EMBEDDING_DIMENSIONS }, () => fill);

function fakeAi() {
  const calls: { model: string; count: number }[] = [];
  const ai: AiBinding = {
    run: async (model, input) => {
      calls.push({ model, count: input.text.length });
      return { shape: [input.text.length, EMBEDDING_DIMENSIONS], data: input.text.map((_, i) => vector(i + 1)) };
    },
  };
  return { ai, calls };
}

function fakeIndex() {
  const stored: unknown[] = [];
  const index: VectorIndexBinding = {
    upsert: async (vectors) => {
      stored.push(...vectors);
      return { count: vectors.length };
    },
    query: async (_vector, options) => ({ matches: [{ id: "m1", score: 0.9 }].slice(0, options.topK) }),
    deleteByIds: async () => ({}),
  };
  return { index, stored };
}

describe("bindings", () => {
  it("say clearly when Workers AI or Vectorize is missing", async () => {
    await expect(getAi({})).rejects.toThrow(AiUnavailableError);
    await expect(getAi({})).rejects.toThrow(/staging, previews and production only/);
    await expect(getVectorIndex({})).rejects.toThrow(/Vectorize/);
    expect(await aiAvailable({})).toBe(false);
  });

  it("return the bindings when present", async () => {
    const env = { AI: fakeAi().ai, VECTORIZE: fakeIndex().index };
    expect(await aiAvailable(env)).toBe(true);
    expect(await getAi(env)).toBe(env.AI);
  });
});

describe("embedTexts", () => {
  it("batches by 100 and keeps order", async () => {
    const { ai, calls } = fakeAi();
    const texts = Array.from({ length: 250 }, (_, i) => `text ${i}`);
    const vectors = await embedTexts(ai, texts);
    expect(vectors).toHaveLength(250);
    expect(calls.map((c) => c.count)).toEqual([100, 100, 50]);
    expect(calls.every((c) => c.model === EMBEDDING_MODEL)).toBe(true);
    expect(vectors[100][0]).toBe(1);
  });

  it("refuses a result of the wrong shape", async () => {
    const ai: AiBinding = { run: async () => ({ data: [[1, 2, 3]] }) };
    await expect(embedTexts(ai, ["x"])).rejects.toThrow(/768/);
  });
});

describe("Vectorize helpers", () => {
  it("stores valid vectors", async () => {
    const { index, stored } = fakeIndex();
    await upsertVectors(index, [{ id: "p1", values: vector(0.1), namespace: "mentor_profiles", metadata: { track: "WEB_DEV" } }]);
    expect(stored).toHaveLength(1);
  });

  it("refuses personal metadata and wrong lengths before storing anything", async () => {
    const { index, stored } = fakeIndex();
    expect(problemsWithVector({ id: "p1", values: [1], metadata: { email: "x@example.com" } })).toEqual([
      "values must have 768 numbers",
      "metadata looks personal: email",
    ]);
    await expect(upsertVectors(index, [{ id: "p1", values: vector(1), metadata: { fullName: "x" } }])).rejects.toThrow(/personal/);
    expect(stored).toEqual([]);
  });

  it("queries with topK", async () => {
    expect(await queryNearest(fakeIndex().index, vector(1), { topK: 1 })).toEqual([{ id: "m1", score: 0.9 }]);
  });
});

describe("vector maths", () => {
  it("computes cosine similarity", () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1);
    expect(cosineSimilarity([0, 0], [1, 0])).toBe(0);
  });

  it("mean-centres so shared direction drops out", () => {
    const people = [
      [10, 1],
      [10, -1],
    ];
    const mean = meanVector(people);
    expect(mean).toEqual([10, 0]);
    expect(cosineSimilarity(people[0], people[1])).toBeGreaterThan(0.9);
    expect(cosineSimilarity(centre(people[0], mean), centre(people[1], mean))).toBeCloseTo(-1);
  });

  it("builds a fellows-by-mentors score matrix", () => {
    expect(similarityMatrix([[1, 0]], [[1, 0], [0, 1]])).toEqual([[1, 0]]);
  });

  it("refuses vectors of different lengths", () => {
    expect(() => cosineSimilarity([1], [1, 2])).toThrow();
    expect(() => meanVector([])).toThrow();
  });
});
