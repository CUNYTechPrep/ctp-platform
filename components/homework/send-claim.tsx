"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { FeedbackToRead } from "@/components/advancement/evidence";
import { ClaimBox, ClaimToRead } from "@/components/homework/entry-box";
import { EntryWork } from "@/components/homework/entry-work";
import { PickPreview, PickTurns } from "@/components/homework/pick-turns";
import type { Post } from "@/components/homework/use-interview";
import { usePicking } from "@/components/homework/use-picking";
import { useReady } from "@/components/homework/use-ready";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { sameClaim } from "@/lib/badges/claim-history";
import type { PartFeedback } from "@/lib/badges/evidence";
import type { Level } from "@/lib/badges/badges";
import { newSaveName } from "@/lib/homework/draft-saver";
import type { Claim, Claims, Dimension } from "@/lib/homework/entry";
import type { EntryWorkFor } from "@/lib/homework/entry-work";
import { copiesOf, dropCopy, dropOldWork, workKeeper, workKey, type Copy } from "@/lib/homework/kept-work";
import { longDay } from "@/lib/homework/weeks";

export type SendClaimProps = {
  itemId: string;
  userId: string;
  part: Dimension;
  /** The whole entry, the way it's saved. */
  claims: Claims;
  state: PartFeedback;
  /** What got that answer, when we kept it. */
  answered: { claim: Claim | null; at: string | null; first: boolean } | null;
  /** Theirs, on a track that has the ladder. */
  level: Level | null;
  /** Their chats, for the part about agents. */
  work: EntryWorkFor | null;
  toClaude: boolean;
  /** The entry's own page. */
  back: string;
  post?: Post;
};

const postJson: Post = async (path, body) => {
  try {
    const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  } catch {
    return null;
  }
};

/** Its own copy in this browser, next to the ones of the entry itself. */
const keptAs = (itemId: string, part: Dimension) => `${itemId}/${part}`;

/** One claim that got "not yet", to change and send again. What they type stays in this browser until they send it. */
export function SendClaim({ itemId, userId, part, claims: saved, state: { words, feedback }, answered, level, work, toClaude, back, post = postJson }: SendClaimProps) {
  const router = useRouter();
  const ready = useReady();
  const [claims, setClaims] = useState(saved);
  const [kept, setKept] = useState(true);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const sent = useRef(false);
  const said = useRef<HTMLParagraphElement>(null);
  const pressed = useRef<HTMLButtonElement>(null);
  // The form lets go of the keyboard while it sends, but a browser that's busy can be later than the answer. Then the button still has it.
  useEffect(() => {
    const at = document.activeElement;
    if (problem && !sending && (at === document.body || at === pressed.current)) said.current?.focus();
  }, [problem, sending]);
  const keeper = useRef<ReturnType<typeof workKeeper> | null>(null);
  const name = useRef("");
  /** What this browser had when the page opened. */
  const older = useRef<Copy[]>([]);
  const isNew = !sameClaim(claims[part], saved[part]);
  useAskBeforeLeaving(() => !sent.current && isNew && !kept, "Your change isn't sent yet, and this browser can't keep it. Leave anyway?");

  useEffect(() => {
    try {
      dropOldWork(localStorage, new Date());
      older.current = copiesOf(localStorage, userId, keptAs(itemId, part));
      const [copy] = older.current;
      keeper.current = workKeeper(workKey(userId, keptAs(itemId, part)), copy);
      name.current = newSaveName();
      const theirs = copy?.work.patch.claims?.[part];
      if (theirs) setClaims((before) => ({ ...before, [part]: theirs }));
    } catch {
      // The browser doesn't let us keep anything. The page still works.
    }
  }, [itemId, part, userId]);

  function change(patch: Partial<Claims["agents"]>) {
    const next = { ...claims, [part]: { ...claims[part], ...patch } };
    setClaims(next);
    setProblem(null);
    setKept(keeper.current?.keep(sameClaim(next[part], saved[part]) ? null : { patch: { claims: next }, expectedUpdatedAt: null, name: name.current, tries: 0, sent: false }) || sameClaim(next[part], saved[part]));
  }
  const picking = usePicking(claims.agents, change);
  const { chat } = picking;

  async function send() {
    setSending(true);
    // What the last try said isn't about this one.
    setProblem(null);
    const { text, link, turns, picked } = claims[part] as Claims["agents"];
    const answer = await post(`/api/homework/items/${encodeURIComponent(itemId)}/claim`, { openedBy: userId, part, claim: { text, link, ...(part === "agents" && { ...(turns !== undefined && { turns }), ...(picked && { picked }) }) }, seen: { words, at: feedback?.at } });
    setSending(false);
    if (answer?.status !== 200) return setProblem((answer?.data as { message?: string } | undefined)?.message ?? "The platform can't be reached right now. Try again in a moment.");
    sent.current = true;
    keeper.current?.keep(null);
    // Only those, because another tab can have words that nobody has sent.
    try {
      for (const copy of older.current) dropCopy(localStorage, copy);
    } catch {
      // The browser doesn't let us.
    }
    toast.success("Sent again", { description: "Whoever reads it sees what changed." });
    router.push(back);
    router.refresh();
  }

  const box = (
    <div className="grid min-w-0 content-start gap-6">
      <FeedbackToRead feedback={feedback} />
      <div className="grid min-w-0 gap-4" inert={sending || !ready}>
        <ClaimBox dimension={part} level={level} claim={claims[part]} picking={part === "agents" && chat ? <PickPreview chat={chat} chosen={picking.chosen} fits={picking.fits} onAdd={picking.add} onCancel={picking.stop} /> : undefined} onChange={change} />
        <div className="flex flex-wrap items-center gap-2">
          <Button ref={pressed} type="button" disabled={sending} onClick={() => void send()}>
            {sending ? "Sending…" : "Send it again"}
          </Button>
          <Button asChild variant="ghost">
            <Link href={back}>Not now</Link>
          </Button>
        </div>
      </div>
      {problem && (
        <p ref={said} tabIndex={-1} role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      <p className="max-w-prose text-sm text-muted-foreground">
        {kept ? "What you type is kept in this browser until you send it." : "This browser can't keep what you type, so send it before you leave this page."} Whoever reads it sees the change once you send it, and you can send it as often as it takes.
      </p>
      {answered?.claim && (
        <section aria-labelledby="before" className="grid gap-2 border-t border-border pt-6">
          <h2 id="before" className="font-heading text-lg font-semibold">
            {answered.first ? "What you sent the first time" : "What you sent before that note"}
          </h2>
          {answered.at && <p className="text-sm text-muted-foreground">{longDay(new Date(answered.at))}</p>}
          <ClaimToRead claims={{ ...saved, [part]: answered.claim }} dimension={part} by="you" />
        </section>
      )}
    </div>
  );
  if (part !== "agents" || !work) return <div className="max-w-3xl">{box}</div>;
  return (
    <div className="grid gap-8 lg:grid-cols-[2fr_3fr]">
      <div className="min-w-0 self-start rounded-xl bg-muted/60 p-4 sm:p-5" inert={sending || !ready}>
        {chat ? (
          <PickTurns chat={chat} already={picking.already} chosen={picking.chosen} onChoose={picking.setChosen} onBack={picking.stop} itemId={itemId} userId={userId} toClaude={toClaude} post={post} />
        ) : (
          <EntryWork work={work} claims={claims} takes={(id) => id === "agents"} userId={userId} cameBack={picking.cameBack} onUse={() => {}} onPick={picking.start} />
        )}
      </div>
      {box}
    </div>
  );
}
