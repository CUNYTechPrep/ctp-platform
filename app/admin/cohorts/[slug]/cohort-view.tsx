import Link from "next/link";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";
import { mayMoveTrack } from "@/lib/admin/scope";
import { daysInWords, WHEN_LABELS } from "@/lib/cohorts/cohorts";
import type { Closing } from "@/lib/cohorts/close";
import type { CohortPage } from "@/lib/cohorts/service";
import { can, TRACK_LABELS, TRACKS, type Who } from "@/lib/permissions";
import { ROLE_LABELS } from "@/lib/roles";
import { TERM_LABELS, TERM_SLUGS, type TermName } from "@/lib/semesters";

import { CohortDialog } from "../cohort-dialog";
import { AddToCohort, RemoveOther, RemovePartner } from "./change-cohort";
import { FinishCohort } from "./finish-cohort";
import { MemberGroup } from "./member-group";
import { SemesterSwitch } from "./semester-switch";

const Section = ({ id, title, body, children }: { id: string; title: string; body?: ReactNode; children: ReactNode }) => (
  <section aria-labelledby={id} className="grid min-w-0 gap-4">
    <div>
      <h2 id={id} className="font-heading text-xl font-semibold">{title}</h2>
      {body && <p className="max-w-prose text-muted-foreground">{body}</p>}
    </div>
    {children}
  </section>
);

const GROUPS = [null, ...TRACKS] as const;

/** Who is in one cohort, by track, with the ones without a track first. */
export function CohortView({ cohort, term, closing, actor }: { cohort: CohortPage; /** The semester whose tracks are shown. */ term: TermName; /** Its router keys. Null for whoever can't finish it. */ closing: Closing | null; /** What the one who looks may do. */ actor: Who }) {
  const manages = can(actor, "cohorts.manage");
  const dropped = cohort.members.filter((member) => member.dropped);
  return (
    <div className="flex flex-col gap-10">
      <PageHeader
        title={cohort.name}
        description={`${WHEN_LABELS[cohort.when]}. ${cohort.semesters.map((one) => `${TERM_LABELS[one.term]}: ${daysInWords(one.startsOn, one.endsOn)}`).join(". ")}.`}
        actions={
          <>
            {manages && <CohortDialog cohort={cohort} pausedKeys={closing?.paused} resumingKeys={closing?.resuming} />}
            <Button asChild variant="outline">
              <Link href={`/admin/cohorts/${cohort.slug}/teams?semester=${TERM_SLUGS[term]}`}>Teams</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/admin/cohorts">Back to cohorts</Link>
            </Button>
          </>
        }
      />
      <Section
        id="people"
        title="Fellows"
        body={`${manages ? "The staff of a track say who's in it." : "Tick people to put them in your track, or to take them out of it."} A fellow has a track in each semester, and changing one leaves the other as it is.`}
      >
        <SemesterSwitch path={`/admin/cohorts/${cohort.slug}`} term={term} running={cohort.when === "over" ? null : cohort.running} />
        {manages && (
          <div className="flex flex-wrap items-end gap-3">
            <AddToCohort cohort={cohort} what="MEMBER" people={cohort.addable.people} />
            <Button asChild variant="outline">
              <Link href="/admin/invitations">Invite someone new</Link>
            </Button>
          </div>
        )}
        {cohort.members.length === 0 && <p className="text-muted-foreground">Nobody is in this cohort yet.</p>}
        {GROUPS.map((track) => {
          const members = cohort.members.filter((member) => member.tracks[term] === track && !member.dropped);
          if (members.length === 0) return null;
          return <MemberGroup key={`${term}-${track}-${members.map(({ id }) => id).join()}`} cohort={cohort} term={term} track={track} title={track ? TRACK_LABELS[track] : `No track for ${TERM_LABELS[term].toLowerCase()} yet`} members={members} moves={GROUPS.filter((to) => mayMoveTrack(actor, track, to))} manages={manages} />;
        })}
        {dropped.length > 0 && <MemberGroup key={`dropped-${dropped.map(({ id }) => id).join()}`} cohort={cohort} term={term} track={null} title="Dropped" members={dropped} moves={[]} manages={manages} />}
      </Section>
      <Section id="partners" title="EPL partners" body="A partner sees by name only the fellows of their cohorts who use the account they pay for. No other fellow can get that account.">
        {manages && <AddToCohort cohort={cohort} what="PARTNER" people={cohort.addable.partners} />}
        {cohort.partners.length === 0 ? (
          <p className="text-muted-foreground">No partner works with this cohort yet.</p>
        ) : (
          <ul aria-labelledby="partners" className="divide-y divide-border rounded-lg border border-border">
            {cohort.partners.map((partner) => (
              <li key={partner.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{partner.name}</p>
                  <p className="truncate text-sm text-muted-foreground">{partner.email}</p>
                </div>
                {manages && <RemovePartner cohort={cohort} partner={partner} />}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section id="others" title="Mentors and staff" body="Who else belongs to this cohort. It shows on their profile, and gives them nothing they couldn't open or change before.">
        {manages && (
          <div className="flex flex-wrap items-end gap-3">
            <AddToCohort cohort={cohort} what="MENTOR" people={cohort.addable.mentors} />
            {can(actor, "staff.manage") ? <AddToCohort cohort={cohort} what="STAFF" people={cohort.addable.staff} /> : <p className="text-sm text-muted-foreground">Only an Admin can add staff.</p>}
          </div>
        )}
        {cohort.others.length === 0 ? (
          <p className="text-muted-foreground">No mentor or staff is in this cohort yet.</p>
        ) : (
          <ul aria-labelledby="others" className="divide-y divide-border rounded-lg border border-border">
            {cohort.others.map((person) => (
              <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{person.name} <span className="font-normal text-muted-foreground">({ROLE_LABELS[person.role]})</span></p>
                  <p className="truncate text-sm text-muted-foreground">{person.email}</p>
                </div>
                {person.removable && <RemoveOther cohort={cohort} person={person} />}
              </li>
            ))}
          </ul>
        )}
      </Section>
      {manages && closing && (
        <Section id="finish" title="Finish the cohort" body="Makes its fellows alumni in one step. You see the list first. They keep their place in this cohort. Their router keys are paused, except the ones of a team.">
          <FinishCohort cohort={cohort} closing={closing} />
        </Section>
      )}
    </div>
  );
}
