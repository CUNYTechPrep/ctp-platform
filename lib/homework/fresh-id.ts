// Apart from diagram-flow.ts, so the server gets it without React Flow.

/** An id made from a name, that nothing else has. */
export function freshId(name: string, taken: { id: string }[]): string {
  const base = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "piece";
  const ids = new Set(taken.map(({ id }) => id));
  let id = base;
  for (let count = 2; ids.has(id); count += 1) id = `${base}-${count}`;
  return id;
}
