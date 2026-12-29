import { isFlag, classDay, outcomeInWords, type OwnClass } from "@/lib/attendance/marks";

import { WhoSees } from "@/components/advancement/card";

import { AskAboutClass } from "./ask-about-class";

/** What needs a word under the table of weeks: a class they can ask about, one that nobody marked, and every reason with its answer. The newest first. */
export function OwnClasses({ classes, userId, now }: { classes: OwnClass[]; userId: string; now: Date }) {
  const shown = classes.filter(({ excusedAhead, outcome, ask, reason, confirmed }) => isFlag(outcome) || ask !== null || excusedAhead || reason !== "" || (confirmed && outcome === null)).reverse();
  if (shown.length === 0) return null;
  return (
    <section aria-labelledby="own-classes" className="grid max-w-3xl gap-1">
      <h3 id="own-classes" className="font-heading text-lg font-semibold">
        Classes you missed, and excuses
      </h3>
      <WhoSees>Staff see your classes without the reasons.</WhoSees>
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
              {one.reason && <p className="text-sm break-words text-muted-foreground">Reason: {one.reason}</p>}
              {(isFlag(one.outcome) || one.ask?.status === "ASKED") && <AskAboutClass classId={one.id} userId={userId} startsAt={one.startsAt} camera={one.outcome === "camera-unexcused"} ask={one.ask} />}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
