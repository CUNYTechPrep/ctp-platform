import { FilterLinks } from "@/components/homework/filter-links";
import type { DocSet } from "@/lib/docs/sets";

const SETS: Record<DocSet, { href: string; text: string }> = { platform: { href: "/docs", text: "Platform" }, development: { href: "/dev-help", text: "Development" }, class: { href: "/class-docs", text: "Class docs" } };

/** Goes from one set of docs to another. Someone who only has one doesn't get it. */
export function DocsSwitch({ sets, current }: { sets: readonly DocSet[]; current: DocSet }) {
  if (sets.length < 2) return null;
  return (
    <div className="mb-6">
      <FilterLinks label="Docs" options={sets.map((set) => ({ ...SETS[set], current: set === current }))} />
    </div>
  );
}
