import type { Closing } from "@/lib/cohorts/close";
import type { CohortPage } from "@/lib/cohorts/service";
import type { Who } from "@/lib/permissions";

import { CohortFrame } from "../cohort-frame";
import { FinishCohort } from "../finish-cohort";

export const FinishView = ({ cohort, closing, actor }: { cohort: CohortPage; /** Its router keys. */ closing: Closing; actor: Who }) => (
  <CohortFrame cohort={cohort} actor={actor} current="/finish" title={`Finish ${cohort.name}`} description="Makes its fellows alumni in one step. You see the list first. They keep their place in this cohort. Their router keys are paused, except the ones of a team.">
    <FinishCohort cohort={cohort} closing={closing} />
  </CohortFrame>
);
