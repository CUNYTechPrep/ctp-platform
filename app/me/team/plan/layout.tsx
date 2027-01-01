import type { ReactNode } from "react";

import { StandInForPlan } from "@/components/team-plan/sprint-writer";

export default function PlanLayout({ children }: { children: ReactNode }) {
  return <StandInForPlan>{children}</StandInForPlan>;
}
