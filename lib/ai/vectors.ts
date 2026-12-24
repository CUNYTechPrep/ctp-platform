// Plain vector maths for matching (docs/ai.md, "Matching with embeddings" in
// the platform plan). Pure and runtime-free, so the Data teams can test their
// scoring with Vitest and fake vectors.

export function dot(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length) throw new Error("Vectors must have the same length.");
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i];
  return sum;
}

export function norm(a: readonly number[]): number {
  return Math.sqrt(dot(a, a));
}

/** Cosine similarity in [-1, 1]. Zero vectors score 0. */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const denominator = norm(a) * norm(b);
  return denominator === 0 ? 0 : dot(a, b) / denominator;
}

/** The element-wise mean of a set of vectors (for a cohort's mean fellow or mentor). */
export function meanVector(vectors: readonly (readonly number[])[]): number[] {
  if (vectors.length === 0) throw new Error("Need at least one vector.");
  const mean = Array.from({ length: vectors[0].length }, () => 0);
  for (const vector of vectors) {
    if (vector.length !== mean.length) throw new Error("Vectors must have the same length.");
    for (let i = 0; i < mean.length; i += 1) mean[i] += vector[i] / vectors.length;
  }
  return mean;
}

/** Subtracts a frozen mean, so scores reflect what makes each person different from their cohort. */
export function centre(vector: readonly number[], mean: readonly number[]): number[] {
  if (vector.length !== mean.length) throw new Error("Vectors must have the same length.");
  return vector.map((value, i) => value - mean[i]);
}

/** Every row against every column, by cosine similarity: scores[i][j] = similarity(rows[i], columns[j]). */
export function similarityMatrix(rows: readonly (readonly number[])[], columns: readonly (readonly number[])[]): number[][] {
  return rows.map((row) => columns.map((column) => cosineSimilarity(row, column)));
}
