import type { CohortPage } from "@/lib/cohorts/service";
import { can, type Who } from "@/lib/permissions";

import { AddToCohort, RemovePartner } from "../change-cohort";
import { CohortFrame } from "../cohort-frame";

/** The EPL partners who work with one cohort. */
export function CohortPartnersView({ cohort, actor }: { cohort: CohortPage; actor: Who }) {
  const manages = can(actor, "cohorts.manage");
  return (
    <CohortFrame cohort={cohort} actor={actor} current="/partners" title={`EPL partners of ${cohort.name}`} description="A partner sees by name only the fellows of their cohorts who use the account they own. No other fellow can get that account.">
      {manages && <AddToCohort cohort={cohort} what="PARTNER" people={cohort.addable.partners} />}
      {cohort.partners.length === 0 ? (
        <p className="text-muted-foreground">No partner works with this cohort yet.</p>
      ) : (
        <ul aria-label="EPL partners" className="divide-y divide-border rounded-lg border border-border">
          {cohort.partners.map((partner) => (
            <li key={partner.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="font-medium">{partner.name}</p>
                <p className="truncate text-sm text-muted-foreground">{partner.email}</p>
              </div>
              {manages && <RemovePartner cohort={cohort} partner={partner} />}
            </li>
          ))}
        </ul>
      )}
    </CohortFrame>
  );
}
