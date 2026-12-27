import Link from "next/link";
import type { ReactNode } from "react";

import { MenuFrame } from "@/components/ctp/menu-frame";
import { Button } from "@/components/ui/button";
import { can, type Who } from "@/lib/permissions";
import { TERM_SLUGS, type TermName } from "@/lib/semesters";

/** The pages of one cohort. The first one has no part of its own in the address. */
const PAGES = [
  { part: "", title: "Fellows", bySemester: true },
  { part: "/teams", title: "Teams", bySemester: true },
  { part: "/partners", title: "EPL partners" },
  { part: "/mentors-and-staff", title: "Mentors and staff" },
  { part: "/finish", title: "Finish the cohort", needs: "cohorts.manage" },
] as const;
export type CohortPart = (typeof PAGES)[number]["part"];

/** Where the parts are that a cohort had when it was one page, by their id then. */
export const oldParts = (slug: string) => ({ partners: `/admin/cohorts/${slug}/partners`, others: `/admin/cohorts/${slug}/mentors-and-staff`, finish: `/admin/cohorts/${slug}/finish` });

type Props = { cohort: { slug: string; name: string }; actor: Who; current: CohortPart; /** Stays picked from one page to the next. */ term?: TermName; title: string; description: string; actions?: ReactNode; children: ReactNode };

/** One page about a cohort, with the menu of the others. */
export function CohortFrame({ cohort, actor, current, term, title, description, actions, children }: Props) {
  const urlOf = (page: (typeof PAGES)[number]) => `/admin/cohorts/${cohort.slug}${page.part}${term && "bySemester" in page ? `?semester=${TERM_SLUGS[term]}` : ""}`;
  return (
    <MenuFrame
      label={cohort.name}
      folded={`All of ${cohort.name}`}
      pages={PAGES.filter((page) => !("needs" in page) || can(actor, page.needs)).map((page) => ({ url: urlOf(page), title: page.title }))}
      current={urlOf(PAGES.find(({ part }) => part === current)!)}
      title={title}
      description={description}
      actions={
        <>
          {actions}
          <Button asChild variant="outline">
            <Link href="/admin/cohorts">Back to cohorts</Link>
          </Button>
        </>
      }
    >
      <div className="grid min-w-0 gap-4">{children}</div>
    </MenuFrame>
  );
}
