import { FilterLinks } from "@/components/homework/filter-links";
import { TERM_LABELS, TERM_SLUGS, TERMS, type TermName } from "@/lib/semesters";

/** Which semester of a cohort the page shows. */
export const SemesterSwitch = ({ path, term, running }: { path: string; term: TermName; running: TermName | null }) => (
  <FilterLinks label="Semester" options={TERMS.map((one) => ({ href: `${path}?semester=${TERM_SLUGS[one]}`, text: `${TERM_LABELS[one]}${one === running ? ", now" : ""}`, current: one === term }))} />
);
