import { MessagesSquare } from "lucide-react";

import { More } from "@/components/advancement/card";
import { OwnFeedback } from "@/components/advancement/evidence";
import { ClaimLink, ClaimList } from "@/components/homework/entry-box";
import { hasTurns, turnsInWords } from "@/components/homework/picked-turns";
import type { EntrySemester } from "@/lib/badges/advocacy";
import { DIMENSIONS, type Claims } from "@/lib/homework/entry";

/** The newest claim for each part, and all of the weeks under it. For the fellow who wrote them. */
export function NewestClaims({ semesters }: { semesters: EntrySemester[] }) {
  const written = semesters.filter(({ entries }) => entries.length > 0);
  const [newest] = written;
  if (!newest) return <p className="text-muted-foreground">Nothing is turned in yet. The newest claim you make for each part goes here.</p>;
  const total = written.reduce((sum, { entries }) => sum + entries.length, 0);
  return (
    <div className="grid gap-4">
      <p>The newest claim you made for each part. This is what your instructor and the CTP staff go by. A claim is always for your next level. A check mark means that they accepted it as evidence, and says for which one.</p>
      <ul className="divide-y divide-border border-y border-border">
        {DIMENSIONS.map(({ id, name }) => {
          const made = newest.entries.filter(({ claims }) => claims[id].text.trim() !== "");
          const accepted = newest.entries.filter(({ feedback }) => feedback[id].feedback?.accepted).length;
          const claim: Claims["agents"] | undefined = made[0]?.claims[id];
          return (
            <li key={id} className="grid gap-1 py-4 sm:grid-cols-[12rem_1fr] sm:gap-4">
              <div>
                <h3 className="font-heading text-lg font-semibold">{name}</h3>
                <p className="text-sm text-muted-foreground">{made.length === 1 ? "1 claim" : `${made.length} claims`}{accepted > 0 && `, ${accepted} accepted`}</p>
              </div>
              {claim && (
                <div className="grid min-w-0 content-start gap-1">
                  <p className="break-words whitespace-pre-wrap">{claim.text}</p>
                  {hasTurns(claim) ? (
                    <p className="flex items-center gap-1.5 text-sm">
                      <MessagesSquare className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      {turnsInWords(claim)}, Week {made[0]!.week}
                    </p>
                  ) : (
                    claim.link && (
                      <p className="text-sm">
                        <ClaimLink link={claim.link} />
                      </p>
                    )
                  )}
                  <OwnFeedback submissionId={made[0]!.submissionId} week={made[0]!.week} part={id} state={made[0]!.feedback[id]} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <More text={total === 1 ? "Read the whole entry" : `Read all ${total} weeks`}>
        {written.map(({ semesterId, name, track, entries }) => (
          <section key={`${semesterId} ${track}`} aria-label={`${name}, ${track}`} className="grid gap-4">
            {written.length > 1 && (
              <h3 className="font-heading text-lg font-semibold">
                {name}, {track}
              </h3>
            )}
            <ul className="divide-y divide-border rounded-lg border border-border">
              {entries.map(({ submissionId, week, claims, feedback }) => (
                <li key={submissionId} className="grid gap-3 p-4">
                  <p className="font-semibold">Week {week}</p>
                  <ClaimList claims={claims} by="you" feedback={Object.fromEntries(DIMENSIONS.map(({ id }) => [id, <OwnFeedback key={id} submissionId={submissionId} week={week} part={id} state={feedback[id]} />]))} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </More>
    </div>
  );
}
