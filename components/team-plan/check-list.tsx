import { Circle, CircleCheck, CircleDashed, CircleX } from "lucide-react";

import type { RoleCheck } from "@/lib/team-badges/role-checks";

const IS: Record<RoleCheck["is"], { text: string; Icon: typeof Circle; color: string }> = {
  done: { text: "Done", Icon: CircleCheck, color: "text-primary" },
  "so far": { text: "So far, so good", Icon: CircleDashed, color: "text-primary" },
  open: { text: "Still open", Icon: Circle, color: "text-muted-foreground" },
  missed: { text: "Not this week", Icon: CircleX, color: "text-muted-foreground" },
};

/** What a role asks for, and how each part went. `over` is for a sprint that's over, where nothing is open anymore. A class that's still ahead can count for it too, and that one stays as it is. */
export const CheckList = ({ label, checks, over = false }: { label: string; checks: RoleCheck[]; over?: boolean }) => (
  <ul aria-label={label} className="grid divide-y divide-border">
    {checks.map(({ goal, now, is }) => {
      const missed = over && (is === "open" || is === "missed");
      const { text, Icon, color } = IS[missed ? "missed" : is];
      return (
        <li key={goal} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-4 first:pt-0 last:pb-0">
          <span className="grid min-w-0 flex-1 basis-60 gap-0.5">
            <span className="font-medium">{goal}</span>
            <span className="text-muted-foreground">{now}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium"><Icon className={`size-5 ${color}`} aria-hidden="true" />{missed ? "Not met" : text}</span>
        </li>
      );
    })}
  </ul>
);
