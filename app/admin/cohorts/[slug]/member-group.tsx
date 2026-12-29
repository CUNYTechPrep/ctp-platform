"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { AskFirst } from "@/components/ctp/ask-first";
import { ChangeMenu } from "@/components/ctp/change-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { CohortMember, CohortPage } from "@/lib/cohorts/service";
import { TRACK_LABELS, type TrackName } from "@/lib/permissions";
import { NOT_DECIDED, TERM_LABELS, TERMS, type TermName } from "@/lib/semesters";

import { sendCohortChange } from "../send";
import { DropMember, RemoveMember, UndoDrop } from "./change-cohort";
import { TrackFromFile } from "./track-from-file";

type Track = TrackName | null;
type Props = { cohort: Pick<CohortPage, "id" | "name">; term: TermName; track: Track; title: string; members: CohortMember[]; /** Where the one who looks may move them. */ moves: Track[]; /** May take people out of the cohort. */ manages: boolean };

const DAY = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" });
const moveInWords = (from: Track, to: Track) => (to === null ? `Take out of ${TRACK_LABELS[from!]}` : from === null ? `Put in ${TRACK_LABELS[to]}` : `Move to ${TRACK_LABELS[to]}`);

/** Their track in the other semester, or in both when they were dropped. Spring's is decided in January, so without one it says that. */
const otherTracks = ({ tracks, dropped, alum }: CohortMember, term: TermName) =>
  TERMS.filter((other) => dropped || other !== term).flatMap((other) => {
    const track = tracks[other];
    return track ? [`${TERM_LABELS[other]}: ${TRACK_LABELS[track]}`] : other === "SPRING" && !dropped && !alum ? [`${TERM_LABELS[other]}: ${NOT_DECIDED}`] : [];
  });

/** The people of one track, of none yet, or the ones who were dropped. */
export function MemberGroup({ cohort, term, track, title, members, moves, manages }: Props) {
  const router = useRouter();
  const id = useId();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const picks = moves.length > 0;
  const pick = (userId: string, on: boolean) =>
    setPicked((now) => {
      const next = new Set(now);
      if (on) next.add(userId);
      else next.delete(userId);
      return next;
    });

  const people = picked.size === 1 ? (members.find((member) => picked.has(member.id))?.name ?? "1 person") : `${picked.size} people`;

  async function move(to: Track, note?: string) {
    setBusy(true);
    const sent = await sendCohortChange("/track", { cohortId: cohort.id, term, userIds: [...picked], from: track, to, note }, to ? `Put ${people} in ${TRACK_LABELS[to]}` : `Took ${people} out of ${TRACK_LABELS[track!]}`);
    setBusy(false);
    if (sent.ok || sent.stale) router.refresh();
    return sent.ok;
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/50 px-4 py-3">
        <h2 id={`${id}-title`} className="font-heading font-semibold">
          {title} <span className="font-normal text-muted-foreground">({members.length})</span>
        </h2>
        {picks && (
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-2">
              <Checkbox id={`${id}-all`} checked={picked.size === members.length ? true : picked.size > 0 ? "indeterminate" : false} onCheckedChange={(on) => setPicked(new Set(on === true ? members.map((member) => member.id) : []))} disabled={busy} />
              <Label htmlFor={`${id}-all`}>Everyone<span className="sr-only"> in {title}</span></Label>
            </span>
            {moves.map((to) => {
              // Putting people in a track takes nothing away, so it doesn't ask.
              const button = (
                <Button key={to ?? "none"} size="sm" variant={to === null ? "outline" : "default"} disabled={busy || picked.size === 0} onClick={track === null ? () => void move(to) : undefined}>
                  {moveInWords(track, to)}
                </Button>
              );
              if (track === null) return button;
              return (
                <AskFirst
                  key={to ?? "none"}
                  trigger={button}
                  name={people}
                  title={to === null ? `Take ${people} out of ${TRACK_LABELS[track]}?` : `Move ${people} to ${TRACK_LABELS[to]}?`}
                  body={<p>{`This is for ${TERM_LABELS[term].toLowerCase()} only. ${TRACK_LABELS[track]} staff don't look after them there anymore. Their class, their team and their homework stay as they are.`}</p>}
                  doIt={to === null ? "Take out" : "Move"}
                  doing={to === null ? "Taking out..." : "Moving..."}
                  keep="Cancel"
                  quiet={to !== null}
                  why="optional"
                  onYes={(note) => move(to, note)}
                />
              );
            })}
            {track === null && <TrackFromFile cohort={cohort} term={term} members={members} mine={moves.filter((to) => to !== null)} />}
          </div>
        )}
      </div>
      <ul aria-labelledby={`${id}-title`} className="divide-y divide-border">
        {members.map((member) => (
          <li key={member.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
            {picks && <Checkbox aria-label={member.name} checked={picked.has(member.id)} onCheckedChange={(on) => pick(member.id, on === true)} disabled={busy} />}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 font-medium">
                {member.publicId ? <Link href={`/people/${member.publicId}`} className="underline-offset-4 hover:underline">{member.name}</Link> : member.name}
                {member.alum && <Badge variant="outline">Alumni</Badge>}
              </div>
              <p className="truncate text-sm text-muted-foreground">{member.email}</p>
              {otherTracks(member, term).length > 0 && <p className="text-sm text-muted-foreground">{otherTracks(member, term).join(". ")}</p>}
              {member.dropped && (
                <p className="text-sm text-muted-foreground">
                  Dropped {DAY.format(member.dropped.at)}
                  {member.dropped.by && ` by ${member.dropped.by}`}
                </p>
              )}
            </div>
            {manages &&
              !member.adminsOnly &&
              (member.dropped ? (
                <UndoDrop cohort={cohort} member={member} />
              ) : (
                <ChangeMenu
                  name={member.name}
                  items={[
                    !member.alum && { text: "Drop", risky: true, window: <DropMember cohort={cohort} member={member} /> },
                    { text: "Remove", risky: true, window: <RemoveMember cohort={cohort} member={member} /> },
                  ]}
                />
              ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
