import { AdvancementCard } from "@/components/advancement/card";
import { WeekTable } from "@/components/advancement/week-table";
import { OwnClasses } from "@/components/attendance/own-classes";
import { toWeekClasses } from "@/lib/attendance/marks";
import type { OwnWeeks } from "@/lib/badges/own";

import { AdvancementFrame, type AdvancementFrameProps } from "../advancement-frame";

/** Their homework, entries and classes as counts, and the classes they can ask about. */
export function WeeksView({ frame, userId, now, own: { top, weeks, classes } }: { frame: AdvancementFrameProps; userId: string; now: Date; own: OwnWeeks }) {
  return (
    <AdvancementFrame {...frame} top={top}>
      <AdvancementCard id="weeks" title="Week by week" main wide>
        <WeekTable own weeks={weeks} classes={toWeekClasses(classes, now).map((one, index) => ({ ...one, cameraShare: classes[index]!.cameraShare }))} />
      </AdvancementCard>
      <OwnClasses classes={classes} userId={userId} now={now} />
    </AdvancementFrame>
  );
}
