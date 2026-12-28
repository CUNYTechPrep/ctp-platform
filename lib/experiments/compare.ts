// Two versions next to each other: how far apart they are, and whether that can be chance. Pure.

export type Counted = { people: number; did: number };
/** In percentage points. The real difference is likely between `low` and `high`. */
export type Compared = { difference: number; low: number; high: number; says: "more" | "less" | "unclear" };

const Z = 1.96;

/** The 95% interval of the difference of two shares, by Agresti and Caffo, which holds for small groups too. */
export function compare(first: Counted, other: Counted): Compared {
  const [a, b] = [first, other].map(({ people, did }) => ({ share: (did + 1) / (people + 2), people: people + 2 })) as [{ share: number; people: number }, { share: number; people: number }];
  const middle = b.share - a.share;
  const wide = Z * Math.sqrt((a.share * (1 - a.share)) / a.people + (b.share * (1 - b.share)) / b.people);
  const [low, high] = [middle - wide, middle + wide].map((part) => Math.round(Math.max(-1, Math.min(1, part)) * 100)) as [number, number];
  return { difference: Math.round((other.did / other.people - first.did / first.people) * 100), low, high, says: middle - wide > 0 ? "more" : middle + wide < 0 ? "less" : "unclear" };
}
