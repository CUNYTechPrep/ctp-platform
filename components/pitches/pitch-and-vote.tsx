"use client";

import { CircleCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { AskFirst } from "@/components/ctp/ask-first";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { ExcuseBox } from "@/components/homework/excuse-box";
import { Button } from "@/components/ui/button";
import type { Excuse } from "@/lib/homework/excuse-state";
import { dropOldWork } from "@/lib/homework/kept-work";
import { dropOldForms, formKeeper, formKey, pitchBoxes, readForm, voteBoxes } from "@/lib/pitches/kept-form";
import { CREDIT, pickIsGone, PREP, WORK, type Picked, type PitchInput, type PitchPage, type VoteInput } from "@/lib/pitches/rules";

import { standing } from "@/lib/pitches/standing";

import { PitchForm } from "./pitch-form";
import { PitchList, PitchText } from "./pitch-text";
import { VoteForm, type Option, type VoteRefused } from "./vote-form";

const NO_ANSWER = "The platform isn't answering, so this may not be saved. What you wrote is still here. Try again in a moment.";
/** So bad wifi doesn't lock the form. */
const WAIT_MS = 15_000;
const TRY_AGAIN = "That didn't work. Try again in a moment.";

/** Null when there's no telling whether it arrived. */
async function post(url: string, body: object): Promise<{ ok: boolean; page?: PitchPage; message?: string; field?: string } | null> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(WAIT_MS) }).catch(() => null);
  if (!response) return null;
  // The time can also run out halfway through the answer. And without words of ours something broke, maybe after it was saved.
  const answer = (await response.json().catch(() => null)) as { page?: PitchPage; message?: string; field?: string } | null;
  return answer && (response.ok || answer.message) ? { ...answer, ok: response.ok } : null;
}

/** Right under what was saved, and always there, so a screen reader hears it change. */
const Said = ({ children }: { children: string | null }) => (
  <p role="status" className={children ? "font-medium" : "sr-only"}>
    {children}
  </p>
);

const OwnPitch = ({ own }: { own: NonNullable<PitchPage["own"]> }) => (
  <div className="grid gap-3 rounded-lg border border-border bg-card p-4">
    <h3 className="wrap-anywhere font-medium">{own.title}</h3>
    <details>
      <summary className="w-fit cursor-pointer text-sm font-medium text-link">Read your pitch</summary>
      <div className="mt-3">
        <PitchText {...own} />
      </div>
    </details>
  </div>
);

type Way = "pitch" | "vote";
/** What the page shows, and what the server had last. The forms keep to what they started from, so a save can't go over another tab's. */
type Shown = PitchPage & { has: Way | null };
const hasOf = ({ own, vote }: PitchPage): Way | null => (own ? "pitch" : vote ? "vote" : null);

/** Nobody does both, so this comes before either form. Changing it takes nothing away: what they typed stays in the other form. */
function PickAWay({ way, busy, onPick }: { way: Way | null; busy: boolean; onPick: (way: Way) => void }) {
  const ways = [
    { key: "pitch", name: "Pitch my own idea", about: "You write what you want to build, and your section reads it." },
    { key: "vote", name: "Vote for two choices", about: "You pick from the pitches and your instructor's list." },
  ] as const;
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-3">Pick one. You can&apos;t do both, and you can change your mind until pitches close.</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {ways.map(({ key, name, about }) => (
          <label key={key} className="flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-4 has-checked:border-primary has-checked:ring-1 has-checked:ring-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring">
            <input type="radio" name="pitch-or-vote" className="mt-1 size-4 shrink-0 accent-primary outline-none" checked={way === key} disabled={busy} onChange={() => onPick(key)} aria-describedby={`way-${key}`} />
            <span className="grid gap-1">
              <span className="font-medium">{name}</span>
              <span id={`way-${key}`} className="text-sm text-muted-foreground">
                {about}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The whole of a PITCH item: pitch or vote, and read what others pitched. */
export function PitchAndVote({ itemId, userId, first, excuse, looking = false }: { itemId: string; userId: string; first: PitchPage; excuse: Excuse | null; /** A TA or an instructor, who has nothing of their own here. */ looking?: boolean }) {
  const router = useRouter();
  const [page, setPage] = useState<Shown>(() => ({ ...first, has: hasOf(first) }));
  /** Whether they could still write when they opened it. A newer `first` doesn't take the form away, with what they typed. */
  const [opened] = useState({ pitches: first.pitches.open, votes: first.votes.open });
  const [said, setSaid] = useState<{ about: Way | "withdrawn"; text: string } | null>(null);
  const [notWithdrawn, setNotWithdrawn] = useState<string | null>(null);
  /** A save is on its way, so they can't go to the other form until it's answered. */
  const [sending, setSending] = useState(false);
  /** Which of the two they're doing. Null until they pick. */
  const [way, setWay] = useState<Way | null>(() => hasOf(first) ?? (first.pitches.open ? null : "vote"));
  /** The form of the pitch is long, so with a pitch it opens when they press for it. */
  const [writing, setWriting] = useState(false);
  const pitchPart = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLHeadingElement>(null);
  const [pitchKey, voteKey] = [formKey(userId, itemId, "pitch"), formKey(userId, itemId, "vote")];
  const [atFirst] = useState(first);
  useEffect(() => {
    // They typed something before that isn't saved, so it's not something to go looking for.
    if (looking) return;
    const typed = (key: string, boxes: typeof pitchBoxes | typeof voteBoxes) => readForm<unknown>(formKeeper(key).read(), boxes, new Date()) !== null;
    if (atFirst.pitches.open && !atFirst.vote && typed(pitchKey, pitchBoxes)) {
      setWay("pitch");
      setWriting(true);
    } else if (!hasOf(atFirst) && atFirst.votes.open && typed(voteKey, voteBoxes)) setWay("vote");
  }, [atFirst, looking, pitchKey, voteKey]);
  function write() {
    setWay("pitch");
    setWriting(true);
    window.setTimeout(() => pitchPart.current?.querySelector("input")?.focus());
  }
  // The button they pressed is gone with the pitch, so they go on from the top, where they pick again.
  const [withdrew, setWithdrew] = useState(0);
  useEffect(() => {
    if (withdrew > 0) window.setTimeout(() => top.current?.focus());
  }, [withdrew]);
  const { pitches, votes, own, vote, others, lines, prepAbout, start, has } = page;
  useEffect(() => {
    try {
      dropOldWork(localStorage, new Date());
      dropOldForms(localStorage, new Date(), { userId, itemId, open: votes.open });
    } catch {
      // The browser doesn't let us look.
    }
  }, [userId, itemId, votes.open]);
  const api = `/api/homework/items/${encodeURIComponent(itemId)}`;
  const options: Option[] = [...others.map(({ id, title, by }) => ({ key: `pitch:${id}` as const, name: `${title}, by ${by}` })), ...lines.map(({ id, title }) => ({ key: `choice:${id}` as const, name: title })), { key: PREP.key, name: PREP.title }];
  const keys = options.map(({ key }) => key);
  const nameOf = (key: Picked | null) => options.find((option) => option.key === key)?.name ?? "Something that isn't on the list anymore";

  /** What was kept of a form that's gone with its save. */
  function forget(key: string) {
    const keeper = formKeeper(key);
    keeper.read();
    keeper.drop();
  }
  /** Null when it's saved. */
  async function send(what: Way, body: object, done: { about: Way | "withdrawn"; text: string }): Promise<VoteRefused | null> {
    setSaid(null);
    setSending(true);
    const answer = await post(`${api}/${what}`, { ...body, openedBy: userId });
    setSending(false);
    if (!answer) return { message: NO_ANSWER };
    const { page: next } = answer;
    if (answer.ok && next) {
      setPage({ ...next, has: hasOf(next) });
      setSaid(done);
      router.refresh();
      return null;
    }
    // Their own pitch and vote stay as this page knows them. Otherwise the next save would go over what another tab saved.
    if (next) setPage((now) => ({ ...next, own: now.own, vote: now.vote, start: now.start, has: hasOf(next) }));
    return { message: answer.message ?? TRY_AGAIN, field: answer.field };
  }
  async function savePitch(pitch: PitchInput) {
    const wrong = await send("pitch", { expected: own?.updatedAt ?? null, replaces: vote?.updatedAt ?? null, pitch }, { about: "pitch", text: vote ? "Your pitch is saved, and your vote is deleted." : "Your pitch is saved." });
    if (!wrong && vote) forget(voteKey);
    return wrong?.message ?? null;
  }
  const saveVote = (input: VoteInput) => send("vote", { expected: vote?.updatedAt ?? null, vote: input }, { about: "vote", text: "Your vote is saved." });
  async function withdraw(): Promise<boolean> {
    const wrong = await send("pitch", { expected: own?.updatedAt, pitch: null }, { about: "withdrawn", text: "Your pitch is withdrawn, so nothing is turned in now. Vote, or write another pitch." });
    setNotWithdrawn(wrong?.message ?? null);
    if (!wrong) {
      forget(pitchKey);
      setWriting(false);
      setWay(null);
      setWithdrew((times) => times + 1);
    }
    return true;
  }
  async function askExcuse(reason: string | null): Promise<string | null> {
    const answer = await post(`${api}/excuse`, { openedBy: userId, reason });
    if (answer?.ok) router.refresh();
    return !answer ? "The platform can't be reached right now. Try again in a moment." : answer.ok ? null : (answer.message ?? TRY_AGAIN);
  }

  const canPitch = pitches.open || opened.pitches;
  const canVote = votes.open || opened.votes;
  const doing = own ? "pitch" : way;
  return (
    <div className="grid gap-10">
      <section aria-labelledby="dates" className="grid gap-3">
        <h2 id="dates" ref={top} tabIndex={-1} className="scroll-mt-20 font-heading text-xl font-semibold">
          Pitch or vote
        </h2>
        {!looking && (
          <p className="flex items-start gap-2 font-medium">
            {has && <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />}
            <span>{standing({ pitches, votes }, has, { gone: vote !== null && pickIsGone(vote, keys), excused: excuse !== null })}</span>
          </p>
        )}
        {!looking && <Said>{said?.about === "withdrawn" ? said.text : null}</Said>}
        <p>Nobody is promised what they pitch or pick. Your instructor puts the teams together.</p>
        {!looking && !own && !vote && canPitch && canVote && (
          <PickAWay
            way={way}
            busy={sending}
            onPick={(next) => {
              setWay(next);
              setWriting(next === "pitch" || writing);
            }}
          />
        )}
        {!looking && doing === "vote" && votes.open && (
          <p>
            <a href="#vote" className="font-medium text-link underline underline-offset-4">
              Go to your vote
            </a>
          </p>
        )}
      </section>

      {/* A form they started stays on the page while they look at the other one, with what they typed. */}
      {!looking && (own || (canPitch && writing)) && (
        <section aria-labelledby="pitch" hidden={doing !== "pitch"} className="grid gap-4">
          <h2 id="pitch" className="font-heading text-xl font-semibold">
            Your pitch
          </h2>
          {canPitch ? (
            <>
              <WhoSeesIt open>The fellows in your section read your pitch with your name, and so do your TA, your instructors and your track&apos;s staff.</WhoSeesIt>
              {vote && (
                <div className="grid justify-items-start gap-2 rounded-lg border border-border bg-muted px-4 py-3 text-sm">
                  <p>Your vote still counts for now. When you turn in your pitch, we delete it.</p>
                  <Button variant="outline" size="sm" disabled={sending} onClick={() => setWay("vote")}>
                    Go back to my vote
                  </Button>
                </div>
              )}
              {writing ? (
                <div ref={pitchPart}>
                  <PitchForm keptAs={pitchKey} keptUntil={votes.until} own={own} start={start} hasVote={vote !== null} closed={!pitches.open} onSave={savePitch} />
                </div>
              ) : (
                <>
                  {own && <OwnPitch own={own} />}
                  {pitches.open && (
                    <Button variant="outline" className="w-fit" onClick={write}>
                      Change my pitch
                    </Button>
                  )}
                </>
              )}
              <Said>{said?.about === "pitch" ? said.text : null}</Said>
              {own && pitches.open && (
                <div className="grid justify-items-start gap-2">
                  <p className="text-sm">Rather vote? Withdraw your pitch first.</p>
                  <AskFirst
                    name="for this homework"
                    title="Withdraw your pitch?"
                    body={<p>We delete what you wrote, and it goes off your section&apos;s list. This homework isn&apos;t turned in anymore until you vote or pitch again.</p>}
                    doIt="Withdraw my pitch"
                    doing="Withdrawing…"
                    keep="Keep my pitch"
                    trigger={<Button variant="outline" size="sm" disabled={sending}>Withdraw my pitch</Button>}
                    onYes={withdraw}
                  />
                  {notWithdrawn && (
                    <p role="alert" className="text-sm text-destructive">
                      {notWithdrawn}
                    </p>
                  )}
                </div>
              )}
            </>
          ) : (
            own && <OwnPitch own={own} />
          )}
        </section>
      )}

      <section aria-labelledby="list" className="grid gap-5">
        <h2 id="list" className="font-heading text-xl font-semibold">
          {doing === "pitch" ? "What others pitched" : "What you can vote for"}
        </h2>
        {pitches.open && <p className="text-sm text-muted-foreground">More pitches can come in until pitches close.</p>}
        <div className="grid gap-3">
          {doing !== "pitch" && <h3 className="font-medium">{looking ? "Pitches" : "Pitches from your section"}</h3>}
          {others.length === 0 ? <p className="text-sm text-muted-foreground">{own ? "Nobody else pitched yet." : "Nobody pitched yet."}</p> : <PitchList pitches={others} level={doing === "pitch" ? "h3" : "h4"} note={(id) => (others.find((pitch) => pitch.id === id)?.changed ? "Changed since you voted for it" : null)} />}
        </div>
        {doing !== "pitch" && (
          <div className="grid gap-3">
            <h3 className="font-medium">Other choices</h3>
            <ul className="divide-y divide-border rounded-lg border border-border bg-card">
              {[...lines, { ...PREP, id: PREP.key, about: prepAbout }].map(({ id, title, about }) => (
                <li key={id} className="min-w-0 p-4">
                  <p className="wrap-anywhere font-medium">{title}</p>
                  {about && <p className="whitespace-pre-line wrap-anywhere text-sm">{about}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {!looking && !own && (vote || canVote) && (
        <section aria-labelledby="vote" hidden={doing !== "vote"} className="grid gap-4">
          <h2 id="vote" tabIndex={-1} className="scroll-mt-20 font-heading text-xl font-semibold">
            Your vote
          </h2>
          <WhoSeesIt>Only you, your instructors and your track&apos;s staff see your vote. Other fellows and your TA don&apos;t.</WhoSeesIt>
          {canVote ? (
            <>
              <VoteForm keptAs={voteKey} keptUntil={votes.until} vote={vote} options={options} closed={!votes.open} onSave={saveVote} />
              <Said>{said?.about === "vote" ? said.text : null}</Said>
              {vote && pitches.open && (
                <div className="grid justify-items-start gap-2">
                  <p className="text-sm">Have an idea of your own now?</p>
                  <AskFirst
                    quiet
                    name="for this homework"
                    title="Pitch instead of voting?"
                    body={<p>You can&apos;t do both. Your vote stays while you write, and we delete it when you turn in your pitch.</p>}
                    doIt="Write a pitch"
                    doing="Opening…"
                    keep="Keep my vote"
                    trigger={<Button variant="outline" size="sm" disabled={sending}>Pitch instead</Button>}
                    onYes={async () => {
                      write();
                      return true;
                    }}
                  />
                </div>
              )}
            </>
          ) : vote && (
            <dl className="grid gap-3 text-sm [&_dd]:wrap-anywhere [&_dt]:font-medium">
              <div>
                <dt>Your first choice</dt>
                <dd>{nameOf(vote.first)}</dd>
              </div>
              {vote.second && (
                <div>
                  <dt>Your second choice</dt>
                  <dd>{nameOf(vote.second)}</dd>
                </div>
              )}
              {vote.reason && (
                <div>
                  <dt>Why</dt>
                  <dd>{vote.reason}</dd>
                </div>
              )}
              {vote.teammates && (
                <div>
                  <dt>Who you&apos;d like on your team</dt>
                  <dd>{vote.teammates}</dd>
                </div>
              )}
              {vote.work.length > 0 && (
                <div>
                  <dt>What you want to work on</dt>
                  <dd>{vote.work.map((work) => WORK[work]).join(", ")}</dd>
                </div>
              )}
              <div>
                <dt>Class credit</dt>
                <dd>{CREDIT[vote.credit]}</dd>
              </div>
            </dl>
          )}
        </section>
      )}

      {!looking && !has && <ExcuseBox excuse={excuse} closed={!votes.open} untilVotesClose onAsk={askExcuse} />}
    </div>
  );
}
