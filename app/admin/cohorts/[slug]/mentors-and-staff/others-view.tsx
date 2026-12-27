import type { CohortPage } from "@/lib/cohorts/service";
import { can, type Who } from "@/lib/permissions";
import { ROLE_LABELS } from "@/lib/roles";

import { AddToCohort, RemoveOther } from "../change-cohort";
import { CohortFrame } from "../cohort-frame";

/** Who else has a place in one cohort. */
export function CohortOthersView({ cohort, actor }: { cohort: CohortPage; actor: Who }) {
  const manages = can(actor, "cohorts.manage");
  return (
    <CohortFrame cohort={cohort} actor={actor} current="/mentors-and-staff" title={`Mentors and staff of ${cohort.name}`} description="Who else belongs to this cohort. It shows on their profile, and gives them nothing they couldn't open or change before.">
      {manages && (
        <div className="flex flex-wrap items-end gap-3">
          <AddToCohort cohort={cohort} what="MENTOR" people={cohort.addable.mentors} />
          {can(actor, "staff.manage") ? <AddToCohort cohort={cohort} what="STAFF" people={cohort.addable.staff} /> : <p className="text-sm text-muted-foreground">Only an Admin can add staff.</p>}
        </div>
      )}
      {cohort.others.length === 0 ? (
        <p className="text-muted-foreground">No mentor or staff is in this cohort yet.</p>
      ) : (
        <ul aria-label="Mentors and staff" className="divide-y divide-border rounded-lg border border-border">
          {cohort.others.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="font-medium">{person.name} <span className="font-normal text-muted-foreground">({ROLE_LABELS[person.role]})</span></p>
                <p className="truncate text-sm text-muted-foreground">{person.email}</p>
              </div>
              {person.removable && <RemoveOther cohort={cohort} person={person} />}
            </li>
          ))}
        </ul>
      )}
    </CohortFrame>
  );
}
