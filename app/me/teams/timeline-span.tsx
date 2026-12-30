import type { Span } from "@/lib/team-plan/timeline";

import { Choice } from "./choice";

/** How much of the semester a timeline shows. */
export function TimelineSpan({ span, address }: { span: Span; address: (span: Span) => string }) {
  return <Choice label="Time" keepsWork of={(["near", "all"] as const).map((one) => ({ href: address(one), text: one === "near" ? "Now and next" : "The whole semester", here: one === span }))} />;
}
