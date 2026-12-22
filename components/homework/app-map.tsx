import { DiagramView } from "@/components/homework/diagram-view";
import type { Diagram } from "@/lib/homework/diagram";

/** The app around a code problem, with the part the fellow writes marked "You are here". */
export function AppMap({ map }: { map: Diagram }) {
  return <DiagramView diagram={map} caption="Where this code lives" />;
}
