import { MessagesSquare } from "lucide-react";

import { More } from "@/components/advancement/card";
import { FeedbackToRead, feedbackToRead } from "@/components/advancement/evidence";
import { ClaimLink, ClaimList } from "@/components/homework/entry-box";
import { pickedInWords } from "@/components/homework/picked-turns";
import type { EntrySemester } from "@/lib/badges/advocacy";
import { acceptedByPart, newestWritten } from "@/lib/badges/evidence";
import { DIMENSIONS, type Claims } from "@/lib/homework/entry";

/** The newest claim for each part, and all of the weeks under it. For the fellow who wrote them. */
export function NewestClaims({ semesters }: { semesters: Omit<EntrySemester, "thanks">[] }) {
  const written = semesters.filter(({ entries }) => entries.length > 0);
  const newest = newestWritten(written);
  if (!newest) return <p className="text-muted-foreground">Nothing is turned in yet. The newest claim you make for each part goes here.</p>;
  const accepted = acceptedByPart(newest.entries);
  const total = written.reduce((sum, { entries }) => sum + entries.length, 0);
  return (
    <div className="grid gap-4">
      <p>This is what your instructor and the CTP staff go by. A check mark means that they accepted it as evidence. It can be for the level you&apos;re at or a lower one, so ask your TA or instructor which one.</p>
      <ul className="divide-y divide-border border-y border-border">
        {DIMENSIONS.map(({ id, name }) => {
          const made = newest.entries.filter(({ claims }) => claims[id].text.trim() !== "");
          const claim: Claims["agents"] | undefined = made[0]?.claims[id];
          return (
            <li key={id} className="grid gap-x-6 gap-y-2 py-4 sm:grid-cols-[12rem_1fr] lg:grid-cols-[12rem_1fr_20rem]">
              <div>
                <h3 className="font-heading text-lg font-semibold">{name}</h3>
                <p className="text-sm text-muted-foreground">{made.length === 1 ? "1 claim" : `${made.length} claims`}{accepted[id] > 0 && `, ${accepted[id]} accepted`}</p>
              </div>
              {claim && (
                <div className="grid min-w-0 content-start gap-1">
                  <p className="break-words whitespace-pre-wrap">{claim.text}</p>
                  {claim.picked?.length || claim.turns?.trim() ? (
                    <p className="flex items-center gap-1.5 text-sm">
                      <MessagesSquare className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      {claim.picked?.length ? `A few turns from ${pickedInWords(claim.picked[0]!.from)}` : "A few turns you pasted"}, Week {made[0]!.week}
                    </p>
                  ) : (
                    claim.link && (
                      <p className="text-sm">
                        <ClaimLink link={claim.link} />
                      </p>
                    )
                  )}
                </div>
              )}
              {claim && (
                <div className="min-w-0 sm:col-start-2 lg:col-start-3">
                  <FeedbackToRead feedback={made[0]!.feedback[id].feedback} />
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
                  <ClaimList claims={claims} by="you" feedback={feedbackToRead(feedback)} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </More>
    </div>
  );
}
