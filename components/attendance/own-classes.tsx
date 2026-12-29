import { isFlag, classDay, outcomeInWords, shareInWords, type OwnClass } from "@/lib/attendance/marks";

import { AskAboutClass } from "./ask-about-class";

/** A fellow's own classes that were, the newest first, and the ones they're already excused from. */
export function OwnClasses({ classes, userId, now }: { classes: OwnClass[]; userId: string; now: Date }) {
  const shown = classes.filter(({ startsAt, excusedAhead, outcome, ask }) => startsAt <= now || excusedAhead || outcome !== null || ask !== null).reverse();
  if (shown.length === 0) return <p className="text-muted-foreground">Your first class hasn&apos;t started yet.</p>;
  return (
    <ul className="divide-y divide-border">
      {shown.map((one) => (
        <li key={one.id} className="grid gap-2 py-3 sm:grid-cols-[14rem_1fr] sm:gap-4">
          <p>
            <span className="font-medium">{classDay(one.startsAt)}</span>
            <span className="block text-sm text-muted-foreground">
              Week {one.week}, {one.inPerson ? "in person" : "remote"}
            </span>
          </p>
          <div className="grid justify-items-start gap-2">
            <p>{outcomeInWords(one, now)}</p>
            {one.cameraShare !== null && <p className="text-sm text-muted-foreground">{shareInWords(one.cameraShare)}</p>}
            {one.reason && <p className="text-sm break-words text-muted-foreground">Reason: {one.reason}</p>}
            {(isFlag(one.outcome) || one.ask?.status === "ASKED") && <AskAboutClass classId={one.id} userId={userId} startsAt={one.startsAt} camera={one.outcome === "camera-unexcused"} ask={one.ask} />}
          </div>
        </li>
      ))}
    </ul>
  );
}
