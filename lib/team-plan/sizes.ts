// How big a feature is, from a label on its issue on GitHub. It makes a sprint's plan and its burndown more honest, and it's only there: a size never
// counts toward a level or a badge, and nobody compares two teams or two people by it. Pure.

import { z } from "zod";

/** The label "size: small" and so on. .github/labels.json has the same ones for this repo. */
export const SIZES = { small: { name: "Small", points: 1 }, medium: { name: "Medium", points: 2 }, large: { name: "Large", points: 4 } } as const;
export type Size = keyof typeof SIZES;
const ORDER = ["small", "medium", "large"] as const satisfies readonly Size[];
export const sizeLabel = (size: Size) => `size: ${size}`;

/** The largest one it has. Null without a size label. */
export const sizeOf = (labels: readonly string[]): Size | null => [...ORDER].reverse().find((size) => labels.some((label) => label.toLowerCase() === sizeLabel(size))) ?? null;
/** One without a size counts as medium, and the page says so. */
export const pointsOf = (size: Size | null): number => SIZES[size ?? "medium"].points;
/** What the team does itself. Live coding counts for none. */
export const pointsIn = (features: readonly { size: Size | null; live?: boolean }[]): number => features.reduce((sum, { size, live }) => sum + (live ? 0 : pointsOf(size)), 0);

const kept = z.record(z.string(), z.enum(ORDER).nullable());
/** What a finished sprint keeps, by the number of each feature: `team_sprints.featureSizes`. A label that changes later changes nothing about it. */
export const sizesToKeep = (features: readonly { number: number; size: Size | null }[]): Record<string, Size | null> => Object.fromEntries(features.map(({ number, size }) => [String(number), size]));
export function keptSizes(value: unknown): Map<number, Size | null> {
  const read = kept.safeParse(value);
  return new Map(read.success ? Object.entries(read.data).map(([number, size]) => [Number(number), size]) : []);
}
