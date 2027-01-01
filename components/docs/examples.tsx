"use client";

// Still examples for the help pages: real parts of the platform, made-up people.
// Nothing in this file may make a request.

import { Example } from "@/components/docs/example";
import { ExcuseRequests } from "@/components/homework/excuse-requests";
import { ProgressBadge } from "@/components/homework/progress-badge";
import { SectionGrid } from "@/components/homework/section-grid";
import type { Progress } from "@/lib/homework/fellow";
import type { GridCell, SectionGrid as Grid } from "@/lib/homework/review";

const STATUSES: [Progress, string][] = [
  ["not-started", "There's nothing from you yet."],
  ["started", "Something is saved, and it isn't turned in."],
  ["turned-in", "It's in. You can still change it until it's due."],
  ["turned-in-late", "It came in after the due date. It counts, and it can't change anymore."],
  ["excuse-asked", "You asked to be excused, and nobody has answered yet."],
  ["excused", "You don't have to do this one."],
  ["past-due", "It's due, and it isn't turned in or excused yet."],
];

/** Only something to read, so screen readers get it too. */
export function StatusList() {
  return (
    <dl className="my-6 grid gap-3">
      {STATUSES.map(([progress, says]) => (
        <div key={progress} className="grid gap-1 sm:grid-cols-[12rem_1fr] sm:items-center">
          <dt>
            <ProgressBadge progress={progress} />
          </dt>
          <dd>{says}</dd>
        </div>
      ))}
    </dl>
  );
}

const DUE = new Date("2027-02-05T20:00:00Z");
const cell = (progress: GridCell["progress"]): GridCell => ({ progress, optional: false, submissionId: null, submittedAt: null, score: null, noOneHelped: false, flagged: false, feedback: null });
const column = (itemId: string, title: string) => ({ itemId, slug: itemId, week: 1, quiz: false, title, interviewPrep: false, sheetHeading: title, due: DUE });
const GRID: Grid = {
  section: { id: "example", name: "Example", slug: "example", cohortId: "example", semesterId: "example", track: "WEB_DEV", mayAnswer: true },
  weeks: [1],
  week: 1,
  columns: [column("a", "The snack vote"), column("b", "Self-advocacy, week 1")],
  rows: [
    { memberId: "1", noOneTwice: false, noneAccepted: null, name: "Rosa Example", signedIn: true, left: false, settled: 2, open: 2, pastDue: 0, cells: [cell("turned-in"), { ...cell("turned-in"), noOneHelped: true, feedback: { is: "given", accepted: 3, of: 4 } }] },
    { memberId: "2", noOneTwice: false, noneAccepted: null, name: "Sam Example", signedIn: true, left: false, settled: 1, open: 2, pastDue: 1, cells: [cell("excused"), cell("past-due")] },
  ],
  excuses: [],
};

export const GridExample = () => (
  <Example caption="There's a row for each fellow and a column for each assignment, under its week. Sam has one past due. Rosa wrote that no one helped this week, and three parts of the entry are accepted.">
    <SectionGrid grid={GRID} />
  </Example>
);

export const ExcuseExample = () => (
  <Example caption="A request has the fellow's reason, with Approve and Don't approve next to it.">
    <ExcuseRequests onAnswer={async () => null} requests={[{ id: "example", status: "ASKED", fellow: "Sam Example", reason: "I was sick this week.", week: 1, title: "The snack vote", askedAt: "2027-02-04T12:00:00.000Z" }]} />
  </Example>
);
