import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isFiltered, peopleHref, type FilterName, type PeopleFilters } from "@/lib/admin/people-filters";
import type { FilterChoice, FilterChoices } from "@/lib/admin/people-search";

import { selectClass } from "./select-class";

const LABELS: Record<FilterName, { label: string; everyone: string }> = {
  role: { label: "Account role", everyone: "Any role" },
  track: { label: "Track this semester", everyone: "Any track" },
  team: { label: "Team", everyone: "Any team" },
  cohort: { label: "Cohort", everyone: "Any cohort" },
  section: { label: "Class", everyone: "Any class" },
  staff: { label: "Staff role", everyone: "Any staff role" },
  can: { label: "Permission", everyone: "Any permission" },
  key: { label: "Router key", everyone: "With or without" },
  backend: { label: "Model backend", everyone: "Any backend" },
};
/** The rest is behind "More filters". */
const FIRST: readonly FilterName[] = ["role", "track", "team"];
const MORE = (Object.keys(LABELS) as FilterName[]).filter((name) => !FIRST.includes(name));

const toOption = ({ value, label }: FilterChoice) => (
  <option key={value} value={value}>
    {label}
  </option>
);

function Filter({ name, value, options }: { name: FilterName; value: string; options: FilterChoice[] }) {
  const groups = [...new Set(options.flatMap(({ group }) => group ?? []))];
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={`people-${name}`}>{LABELS[name].label}</Label>
      <select id={`people-${name}`} name={name} defaultValue={value} className={selectClass}>
        <option value="">{LABELS[name].everyone}</option>
        {options.filter(({ group }) => !group).map(toOption)}
        {groups.map((group) => (
          <optgroup key={group} label={group}>
            {options.filter((option) => option.group === group).map(toOption)}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

/** The search and the filters. They go in the address, so a list can be bookmarked. */
export function PeopleSearch({ filters, choices, closed }: { filters: PeopleFilters; choices: FilterChoices; closed: boolean }) {
  const show = (names: readonly FilterName[]) => names.flatMap((name) => (choices[name] ? [<Filter key={name} name={name} value={filters[name] ?? ""} options={choices[name]} />] : []));
  const more = show(MORE);
  return (
    // A new form for a new address, so the boxes always say what's in the list.
    <form key={peopleHref(filters, 1, closed)} method="get" action="/admin/people" role="search" aria-label="People" className="grid gap-4 rounded-lg border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
      {closed && <input type="hidden" name="show" value="closed" />}
      <div className="flex min-w-0 flex-col gap-2">
        <Label htmlFor="people-q">Name, email or GitHub login</Label>
        <Input id="people-q" name="q" type="search" defaultValue={filters.q} maxLength={80} />
      </div>
      {show(FIRST)}
      {more.length > 0 && (
        <details open={MORE.some((name) => filters[name])} className="sm:col-span-2 lg:col-span-4">
          <summary className="w-fit cursor-pointer text-sm font-medium">More filters</summary>
          <div className="grid gap-4 pt-4 sm:grid-cols-2 lg:grid-cols-4">{more}</div>
        </details>
      )}
      <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-4">
        <Button type="submit">Apply</Button>
        {(filters.q || isFiltered(filters)) && (
          <Button asChild variant="ghost">
            <Link href={peopleHref({ q: "" }, 1, closed)}>Clear</Link>
          </Button>
        )}
      </div>
    </form>
  );
}
