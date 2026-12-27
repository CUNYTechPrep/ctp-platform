import Link from "next/link";

import { FilterLinks } from "@/components/homework/filter-links";
import { Button } from "@/components/ui/button";
import { mayMoveTrack } from "@/lib/admin/scope";
import { daysInWords, WHEN_LABELS } from "@/lib/cohorts/cohorts";
import type { CohortPage } from "@/lib/cohorts/service";
import { can, TRACK_LABELS, TRACKS, type Who } from "@/lib/permissions";
import { NOT_DECIDED, TERM_LABELS, TERM_SLUGS, type TermName } from "@/lib/semesters";

import { CohortDialog } from "../cohort-dialog";
import { AddToCohort } from "./change-cohort";
import { CohortFrame } from "./cohort-frame";
import { MemberGroup } from "./member-group";
import { SemesterSwitch } from "./semester-switch";

const GROUPS = [null, ...TRACKS] as const;

type Props = {
  cohort: CohortPage;
  /** The semester whose tracks are shown. */
  term: TermName;
  /** Only the fellows without a track in that semester. */
  onlyUndecided?: boolean;
  /** The keys that finishing it paused. */
  paused?: { paused: number; resuming: number };
  /** What the one who looks may do. */
  actor: Who;
};

/** The fellows of one cohort, by track, with the ones without a track first. */
export function CohortView({ cohort, term, onlyUndecided = false, paused, actor }: Props) {
  const manages = can(actor, "cohorts.manage");
  const dropped = cohort.members.filter((member) => member.dropped);
  const here = cohort.members.filter((member) => !member.dropped);
  const undecided = here.filter((member) => member.tracks[term] === null);
  const spring = cohort.semesters.find((one) => one.term === "SPRING");
  const path = `/admin/cohorts/${cohort.slug}?semester=${TERM_SLUGS[term]}`;
  const noTrack = term === "SPRING" ? NOT_DECIDED : "No track for fall yet";
  return (
    <CohortFrame
      cohort={cohort}
      actor={actor}
      current=""
      term={term}
      title={`Fellows of ${cohort.name}`}
      description={`${WHEN_LABELS[cohort.when]}. ${cohort.semesters.map((one) => `${TERM_LABELS[one.term]}: ${daysInWords(one.startsOn, one.endsOn)}`).join(". ")}.`}
      actions={manages && <CohortDialog cohort={cohort} pausedKeys={paused?.paused} resumingKeys={paused?.resuming} />}
    >
      <p className="max-w-prose text-muted-foreground">
        {manages ? "The staff of a track say who's in it." : "Tick people to put them in your track, or to take them out of it."} A fellow has a track in each semester, and changing one leaves the other as it is. Until spring starts, the staff of their fall track look after them.
      </p>
      <SemesterSwitch path={`/admin/cohorts/${cohort.slug}`} term={term} running={cohort.when === "over" ? null : cohort.running} />
      {!spring?.startsOn && cohort.when !== "over" && (
        <p role="note" className="max-w-prose rounded-lg border border-border bg-muted/50 px-4 py-3 text-sm">
          Spring has no first day yet. Until it has one, this cohort stays in fall, and spring tracks don&apos;t count. {manages ? "Press Edit to set it." : "A Cohort manager can set it."}
        </p>
      )}
      {(onlyUndecided || undecided.length > 0) && <FilterLinks label="Show" options={[{ href: path, text: `Everyone (${cohort.members.length})`, current: !onlyUndecided }, { href: `${path}&only=undecided`, text: `${noTrack} (${undecided.length})`, current: onlyUndecided }]} />}
      {manages && (
        <div className="flex flex-wrap items-end gap-3">
          <AddToCohort cohort={cohort} what="MEMBER" people={cohort.addable.people} />
          <Button asChild variant="outline">
            <Link href="/admin/invitations">Invite someone new</Link>
          </Button>
        </div>
      )}
      {cohort.members.length === 0 && <p className="text-muted-foreground">Nobody is in this cohort yet.</p>}
      {onlyUndecided && undecided.length === 0 && <p className="text-muted-foreground">Everyone has a track for {TERM_LABELS[term].toLowerCase()}.</p>}
      {GROUPS.map((track) => {
        const members = here.filter((member) => member.tracks[term] === track);
        if (members.length === 0 || (onlyUndecided && track !== null)) return null;
        return <MemberGroup key={`${term}-${track}-${members.map(({ id }) => id).join()}`} cohort={cohort} term={term} track={track} title={track ? TRACK_LABELS[track] : noTrack} members={members} moves={GROUPS.filter((to) => mayMoveTrack(actor, track, to))} manages={manages} />;
      })}
      {dropped.length > 0 && !onlyUndecided && <MemberGroup key={`dropped-${dropped.map(({ id }) => id).join()}`} cohort={cohort} term={term} track={null} title="Dropped" members={dropped} moves={[]} manages={manages} />}
    </CohortFrame>
  );
}
