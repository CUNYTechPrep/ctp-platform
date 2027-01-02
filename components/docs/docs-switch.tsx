import { FilterLinks } from "@/components/homework/filter-links";
import type { DocSet } from "@/lib/docs/sets";

const SETS: Record<DocSet, { href: string; text: string }> = { help: { href: "/docs", text: "Help" }, docs: { href: "/dev-help", text: "Docs" }, class: { href: "/class-docs", text: "Class docs" } };

/** Goes from one set of pages to another, by the names in the top bar and the menu. */
export function DocsSwitch({ sets, current }: { sets: readonly DocSet[]; current: DocSet }) {
  return (
    <div className="mb-6">
      <FilterLinks label="Read" options={sets.map((set) => ({ ...SETS[set], current: set === current }))} />
    </div>
  );
}
