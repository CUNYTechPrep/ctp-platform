// Which label changes bring the repo in line with .github/labels.json. Pure,
// so it is unit tested; scripts/sync-labels.mjs applies the plan. Labels that
// exist in the repo but not in the file are left alone.

/**
 * @param {{ name: string, color: string, description?: string }[]} wanted
 * @param {{ name: string, color: string, description?: string | null }[]} existing
 * @returns {{ create: object[], update: object[] }}
 */
export function planLabels(wanted, existing) {
  const byName = new Map(existing.map((label) => [label.name.toLowerCase(), label]));
  const create = [];
  const update = [];
  const seen = new Set();
  for (const label of wanted) {
    const key = label.name.toLowerCase();
    if (seen.has(key)) throw new Error(`Label "${label.name}" is listed twice.`);
    seen.add(key);
    if (!/^[0-9a-f]{6}$/i.test(label.color)) throw new Error(`Label "${label.name}" needs a six-digit hex color.`);
    const current = byName.get(key);
    const description = label.description ?? "";
    if (!current) {
      create.push({ name: label.name, color: label.color.toLowerCase(), description });
    } else if (
      current.name !== label.name ||
      current.color.toLowerCase() !== label.color.toLowerCase() ||
      (current.description ?? "") !== description
    ) {
      update.push({ currentName: current.name, name: label.name, color: label.color.toLowerCase(), description });
    }
  }
  return { create, update };
}
