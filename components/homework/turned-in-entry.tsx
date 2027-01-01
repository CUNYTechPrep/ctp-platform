"use client";

import Link from "next/link";
import { Fragment, useRef, useState, type ReactNode } from "react";

import { More } from "@/components/advancement/card";
import { FeedbackToRead, OwnFeedback } from "@/components/advancement/evidence";
import { ClaimLink, ClaimToRead } from "@/components/homework/entry-box";
import { KudosToRead } from "@/components/homework/kudos-box";
import { hasTurns, turnsInWords } from "@/components/homework/picked-turns";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { sameClaim } from "@/lib/badges/claim-history";
import type { EntryFeedback } from "@/lib/badges/evidence";
import { DIMENSIONS, type Claims, type Dimension } from "@/lib/homework/entry";

export type EntryPart = Dimension | "kudos";
/** What the platform has of an entry that's turned in. `claims` is what the feedback is about. */
export type TurnedIn = { submissionId: string; week: number; claims: Claims; feedback: EntryFeedback; /** The parts that closed when they moved up. */ closed: Dimension[]; /** The semester is over. */ ended?: boolean; /** Where one part gets changed and sent again: this, with the part at the end. */ claimPage: string };

/** One claim, with the turns from a chat folded. */
function Claim({ claims, id }: { claims: Claims; id: Dimension }) {
  const claim: Claims["agents"] = claims[id];
  if (id !== "agents" || !hasTurns(claim))
    return (
      <>
        <p className="max-w-prose break-words whitespace-pre-wrap">{claim.text || "Nothing written yet."}</p>
        {claim.link && <ClaimLink link={claim.link} />}
      </>
    );
  return (
    <>
      <p className="max-w-prose break-words whitespace-pre-wrap">{claim.text || "Nothing written yet."}</p>
      <div className="text-sm">
        <More text={turnsInWords(claim)}>
          <ClaimToRead claims={{ ...claims, agents: { ...claim, text: " " } }} dimension={id} by="you" />
        </More>
      </div>
    </>
  );
}

/**
 * An entry that's turned in, for the fellow who wrote it: each part with its feedback, and a way to change what can still change. A part
 * that got "not yet" has a page of its own for that, and stays open after its week. `boxes` has the parts they're changing here.
 */
export function TurnedInEntry({ entry: { submissionId, week, claims: saved, feedback, closed, ended = false, claimPage }, claims, canChange, boxes, onChange }: { entry: TurnedIn; /** As they are on the page now. */ claims: Claims; /** The week isn't over yet. */ canChange: boolean; boxes: Partial<Record<EntryPart, ReactNode>>; onChange: (part: EntryPart) => void }) {
  const [asking, setAsking] = useState<Dimension | null>(null);
  const agreed = useRef<Dimension | null>(null);
  const isOpen = (id: Dimension) => feedback[id].feedback?.notYet === true && !closed.includes(id) && !ended;
  // Once the week is over, what they can still do comes first.
  const first = canChange ? [] : DIMENSIONS.filter(({ id }) => isOpen(id));
  const rest = DIMENSIONS.filter((one) => !first.includes(one));

  const part = ({ id, name }: (typeof DIMENSIONS)[number]) => {
    const { words, feedback: given } = feedback[id];
    const box = boxes[id];
    // Also without a box, because what this browser kept can be back on the page.
    const now = given && !sameClaim(claims[id], saved[id]) ? { ...given, accepted: false, level: null, changed: true } : given;
    return (
      <section key={id} aria-label={name} className="grid min-w-0 justify-items-start gap-2">
        {box ? <div className="w-full">{box}</div> : <h3 className="font-medium">{name}</h3>}
        {!box && <Claim claims={claims} id={id} />}
        {box ? <FeedbackToRead feedback={now} className="w-full" /> : given ? <OwnFeedback submissionId={submissionId} week={week} part={id} state={{ words, feedback: now }} /> : <p className="text-sm text-muted-foreground">Nobody has read this part yet.</p>}
        {isOpen(id) ? (
          <>
            <Button asChild variant={given!.changed ? "outline" : "default"}>
              <Link href={`${claimPage}/${id}`}>
                Change it and send it again<span className="sr-only"> in {name}</span>
              </Link>
            </Button>
            {!canChange && <p className="text-sm text-muted-foreground">It stays open until it&apos;s accepted, and it&apos;s never late.</p>}
          </>
        ) : ended && given?.notYet ? (
          <p className="text-sm text-muted-foreground">The semester is over, so this claim is closed.</p>
        ) : closed.includes(id) ? (
          <p className="text-sm text-muted-foreground">You moved up after this answer, so this claim is closed. Your next ones are for your next level.</p>
        ) : (
          canChange &&
          !box && (
            <Button type="button" variant="outline" onClick={() => (given?.accepted ? setAsking(id) : onChange(id))}>
              Change it<span className="sr-only"> in {name}</span>
            </Button>
          )
        )}
      </section>
    );
  };

  return (
    <div className="grid min-w-0 gap-5 rounded-xl border border-border bg-card p-4 text-card-foreground">
      {first.map((one) => (
        <Fragment key={one.id}>{part(one)}</Fragment>
      ))}
      {first.length > 0 && <hr className="border-border" />}
      {rest.map(part)}
      <section aria-label="Who helped" className="grid min-w-0 justify-items-start gap-2">
        {boxes.kudos ? (
          <div className="w-full">{boxes.kudos}</div>
        ) : (
          <>
            <h3 className="font-medium">Who helped</h3>
            <KudosToRead kudos={claims.kudos} />
            {canChange && (
              <Button type="button" variant="outline" onClick={() => onChange("kudos")}>
                Change it<span className="sr-only"> in Who helped</span>
              </Button>
            )}
          </>
        )}
      </section>
      <Dialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <DialogContent
          onCloseAutoFocus={(event) => {
            const id = agreed.current;
            agreed.current = null;
            if (!id) return;
            // The box takes the focus as it opens, so not while the window still holds it.
            event.preventDefault();
            onChange(id);
          }}
        >
          <DialogHeader>
            <DialogTitle>Change a claim that was accepted?</DialogTitle>
            <DialogDescription>It won&apos;t count as evidence until someone reads it again. Your level doesn&apos;t change either way.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setAsking(null)}>
              Keep it as it is
            </Button>
            <Button
              onClick={() => {
                agreed.current = asking;
                setAsking(null);
              }}
            >
              Change it
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
