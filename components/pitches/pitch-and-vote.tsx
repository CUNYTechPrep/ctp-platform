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
import { dropOldForms, formKeeper, formKey, pitchBoxes, readForm } from "@/lib/pitches/kept-form";
import { CREDIT, isTheirProject, pickIsGone, PREP, WORK, type Picked, type PitchInput, type PitchPage, type VoteInput } from "@/lib/pitches/rules";
import { pitchSaved, standing, withdrawn, type Has } from "@/lib/pitches/standing";

import { PitchForm } from "./pitch-form";
import { PitchList, PitchText } from "./pitch-text";
import type { Option } from "./rank-list";
import { VoteForm, type VoteRefused } from "./vote-form";

const NO_ANSWER = "The platform isn't answering, so this may not be saved. What you wrote is still here. Try again in a moment.";
/** So bad wifi doesn't lock the form. */
const WAIT_MS = 15_000;
const TRY_AGAIN = "That didn't work. Try again in a moment.";

/** Null when there's no telling whether it arrived. */
async function post(url: string, body: object): Promise<{ ok: boolean; /** Someone changed it meanwhile. */ clash: boolean; page?: PitchPage; message?: string; field?: string } | null> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(WAIT_MS) }).catch(() => null);
  if (!response) return null;
  // The time can also run out halfway through the answer. And without words of ours something broke, maybe after it was saved.
  const answer = (await response.json().catch(() => null)) as { page?: PitchPage; message?: string; field?: string } | null;
  return answer && (response.ok || answer.message) ? { ...answer, ok: response.ok, clash: response.status === 409 } : null;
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
        <p className="mt-3 text-sm">
          <span className="font-medium">For class credit:</span> {own.credit ? CREDIT[own.credit] : "You didn't say"}
        </p>
      </div>
    </details>
  </div>
);

const OffTheList = () => (
  <p className="rounded-lg border border-border bg-muted px-4 py-3 text-sm">
    <span className="font-medium">An instructor took your pitch off the list.</span> Your section can&apos;t see it or rank it. Talk to your instructor about it.
  </p>
);

const Elsewhere = ({ what }: { what: "pitch" | "vote" }) => <p role="status" className="text-sm">You changed your {what === "vote" ? "ranking" : "pitch"} in another tab or on another device. Reload the page to see the newest.</p>;

/**
 * What this page knows of the part that a save wasn't about. A newer one from another tab isn't in its form, so it stays out of the
 * page: the next save would go over it otherwise. With the same date the server's is right.
 */
const keep = <Part extends { updatedAt: string } | null>(mine: Part, server: Part): Part => (mine?.updatedAt === server?.updatedAt ? server : mine);
const isNewer = (server: { updatedAt: string } | null, mine: { updatedAt: string } | null) => (server?.updatedAt ?? "") > (mine?.updatedAt ?? "");

type Own = PitchPage["own"];
type Saved = Pick<PitchPage, "own" | "vote">;
/** The same pitch, on or off the list by whichever of the two knows the last change. An instructor's change leaves its date alone. */
const onOrOff = (own: Own, other: Own): Own => (own && other && own.id === other.id && (other.offChangedAt ?? "") > (own.offChangedAt ?? "") ? { ...own, off: other.off, offChangedAt: other.offChangedAt } : own);

/** What the page shows, what the server had last, and which part another tab saved since. The forms keep to what they started from. */
type Shown = PitchPage & { server: Saved; elsewhere: "pitch" | "vote" | null };
const hasOf = ({ own, vote }: Saved): Has => ({ pitch: own !== null && !own.off, off: own?.off ?? false, theirs: isTheirProject(own), vote: vote !== null });

/** The whole of a PITCH item: pitch, read what others pitched, and rank them. */
export function PitchAndVote({ itemId, userId, first, excuse, looking = false }: { itemId: string; userId: string; first: PitchPage; excuse: Excuse | null; /** A TA or an instructor, who has nothing of their own here. */ looking?: boolean }) {
  const router = useRouter();
  const [page, setPage] = useState<Shown>(() => ({ ...first, server: { own: first.own, vote: first.vote }, elsewhere: null }));
  /** Whether they could still write when they opened it. A newer `first` doesn't take the form away, with what they typed. */
  const [opened] = useState({ pitches: first.pitches.open, votes: first.votes.open });
  const [said, setSaid] = useState<{ about: "pitch" | "vote"; text: string } | null>(null);
  const [notWithdrawn, setNotWithdrawn] = useState<string | null>(null);
  /** The form of the pitch is long, so it opens when they press for it. */
  const [writing, setWriting] = useState(false);
  const pitchPart = useRef<HTMLDivElement>(null);
  const pitchKey = formKey(userId, itemId, "pitch");
  useEffect(() => {
    // They typed something before that isn't saved, so it's not something to go looking for.
    if (first.pitches.open && !looking && readForm(formKeeper(pitchKey).read(), pitchBoxes, new Date())) setWriting(true);
  }, [first, looking, pitchKey]);
  function write() {
    setWriting(true);
    window.setTimeout(() => pitchPart.current?.querySelector("input")?.focus());
  }
  /** How often each part was answered. The two forms can save at the same time, and then the last answer can know less than the page. */
  const answered = useRef({ pitch: 0, vote: 0 });
  const { pitches, votes, own, vote, others, lines, prepAbout, start, onTeam, elsewhere } = page;
  const has = hasOf(page.server);
  useEffect(() => {
    try {
      dropOldWork(localStorage, new Date());
      dropOldForms(localStorage, new Date(), { userId, itemId, open: votes.open });
    } catch {
      // The browser doesn't let us look.
    }
  }, [userId, itemId, votes.open]);
  const api = `/api/homework/items/${encodeURIComponent(itemId)}`;
  // Their own is a choice like the others. Nobody picks it for them. Another tab can have withdrawn it, while its form is still here.
  const options: Option[] = [...(own && has.pitch ? [{ key: `pitch:${own.id}` as const, name: `${own.title}, your pitch` }] : []), ...others.map(({ id, title, by, solo }) => ({ key: `pitch:${id}` as const, name: `${title}, by ${by}${solo ? ", who wants to build it alone" : ""}` })), ...lines.map(({ id, title }) => ({ key: `choice:${id}` as const, name: title })), { key: PREP.key, name: PREP.title }];
  const keys = options.map(({ key }) => key);
  const nameOf = (key: Picked | null) => options.find((option) => option.key === key)?.name ?? "Something that isn't on the list anymore";

  /** Null when it's saved. */
  async function send(what: "pitch" | "vote", body: object, done: string | ((page: PitchPage) => string)): Promise<VoteRefused | null> {
    setSaid(null);
    const other = what === "pitch" ? "vote" : "pitch";
    const before = answered.current[other];
    const answer = await post(`${api}/${what}`, { ...body, openedBy: userId });
    if (!answer) return { message: NO_ANSWER };
    const { page: next } = answer;
    answered.current[what]++;
    const otherIsNewer = answered.current[other] !== before;
    // An answer that knows less than the page doesn't open a date again either.
    const datesNow = (now: Shown, server: PitchPage) => (otherIsNewer ? { pitches: now.pitches, votes: now.votes } : { pitches: server.pitches, votes: server.votes });
    // The part that this save was about comes from its own answer. An instructor can take the pitch off between the two answers.
    const serverNow = ({ server: before }: Shown, { own, vote }: PitchPage): Saved => ({ own: otherIsNewer && other === "pitch" ? onOrOff(before.own, own) : onOrOff(own, before.own), vote: otherIsNewer && other === "vote" ? before.vote : vote });
    if (answer.ok && next) {
      // By what the page knows when the answer comes, because the other form can be saved meanwhile.
      if (what === "pitch") setPage((now) => ({ ...next, ...datesNow(now, next), own: serverNow(now, next).own, vote: keep(now.vote, next.vote), server: serverNow(now, next), elsewhere: otherIsNewer ? now.elsewhere : isNewer(next.vote, now.vote) ? "vote" : null }));
      else setPage((now) => ({ ...next, ...datesNow(now, next), own: onOrOff(keep(now.own, next.own), serverNow(now, next).own), start: now.start, server: serverNow(now, next), elsewhere: otherIsNewer ? now.elsewhere : isNewer(next.own, now.own) ? "pitch" : null }));
      setSaid({ about: what, text: typeof done === "string" ? done : done(next) });
      router.refresh();
      return null;
    }
    // Their own pitch and vote stay as this page knows them. Otherwise the next save would go over what another tab saved.
    if (next) setPage((now) => ({ ...next, ...datesNow(now, next), own: onOrOff(now.own, serverNow(now, next).own), vote: now.vote, start: now.start, server: serverNow(now, next), elsewhere: now.elsewhere }));
    return { message: answer.message ?? TRY_AGAIN, field: answer.field };
  }
  const savePitch = async (pitch: PitchInput) => (await send("pitch", { expected: own?.updatedAt ?? null, pitch }, ({ own: saved }) => pitchSaved(isTheirProject(saved), vote !== null, saved?.off)))?.message ?? null;
  const saveVote = (input: VoteInput) => send("vote", { expected: vote?.updatedAt ?? null, vote: input }, "Your ranking is saved.");
  async function withdraw(): Promise<boolean> {
    const wrong = await send("pitch", { expected: own?.updatedAt, pitch: null }, withdrawn(vote !== null, vote !== null && own !== null && vote.picks.includes(`pitch:${own.id}`)));
    setNotWithdrawn(wrong?.message ?? null);
    if (!wrong) {
      const keeper = formKeeper(pitchKey);
      keeper.read();
      keeper.drop();
      setWriting(false);
    }
    return true;
  }
  async function askExcuse(reason: string | null): Promise<string | null> {
    const answer = await post(`${api}/excuse`, { openedBy: userId, reason });
    // With an answer to their request in the meantime, the page shows that. Any other time a new page would take away what they typed.
    if (answer?.ok || answer?.clash) router.refresh();
    return !answer ? "The platform can't be reached right now. Try again in a moment." : answer.ok ? null : (answer.message ?? TRY_AGAIN);
  }

  const turnedIn = has.theirs || has.vote;
  // A pitch for class credit was turned in, and it stays that way when an instructor takes it off the list.
  const mayAsk = !turnedIn && !(own?.off && own.credit === "YES");
  return (
    <div className="grid gap-10">
      <section aria-labelledby="dates" className="grid gap-3">
        <h2 id="dates" className="font-heading text-xl font-semibold">
          Rank your choices
        </h2>
        {!looking && (
          <p className="flex items-start gap-2 font-medium">
            {turnedIn && <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />}
            <span>{standing({ pitches, votes }, has, { gone: vote !== null && pickIsGone(vote.picks, keys), excused: excuse !== null, onTeam })}</span>
          </p>
        )}
        {!has.theirs && <p>A first choice isn&apos;t promised. Your instructor puts the teams together.</p>}
        {!looking && votes.open && !has.theirs && (
          <p>
            <a href="#vote" className="font-medium text-link underline underline-offset-4">
              Go to your ranking
            </a>
          </p>
        )}
      </section>

      {!looking && (own || pitches.open || opened.pitches) && (
        <section aria-labelledby="pitch" className="grid gap-4">
          <h2 id="pitch" className="font-heading text-xl font-semibold">
            Your pitch
          </h2>
          {pitches.open || opened.pitches ? (
            <>
              <p>Have an idea you want to build? Pitch it, and your section can rank it too. This part is up to you.</p>
              {has.off && <OffTheList />}
              <WhoSeesIt open>{has.off ? <>Your TA, your instructors and your track&apos;s staff read your pitch with your name. The fellows in your section don&apos;t while it&apos;s off the list.</> : <>The fellows in your section read your pitch with your name, and so do your TA, your instructors and your track&apos;s staff.</>}</WhoSeesIt>
              {writing ? (
                <div ref={pitchPart}>
                  <PitchForm keptAs={pitchKey} keptUntil={votes.until} own={own} start={start} closed={!pitches.open} onSave={savePitch} />
                </div>
              ) : (
                <>
                  {own && <OwnPitch own={own} />}
                  {pitches.open && (
                    <Button variant="outline" className="w-fit" onClick={write}>
                      {own ? "Change my pitch" : "Write a pitch"}
                    </Button>
                  )}
                </>
              )}
              <Said>{said?.about === "pitch" ? said.text : null}</Said>
              {elsewhere === "pitch" && <Elsewhere what="pitch" />}
              {own && pitches.open && (
                <div className="grid justify-items-start gap-2">
                  <AskFirst
                    name="for this homework"
                    title="Withdraw your pitch?"
                    body={<p>We delete what you wrote, and it goes off your section&apos;s list. Whoever ranked it can pick something else.{own.credit === "YES" && !vote && " You have to rank your choices then, because this homework won't be turned in anymore."}</p>}
                    doIt="Withdraw my pitch"
                    doing="Withdrawing…"
                    keep="Keep my pitch"
                    trigger={<Button variant="outline" size="sm">Withdraw my pitch</Button>}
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
            own && (
              <>
                {has.off && <OffTheList />}
                <OwnPitch own={own} />
              </>
            )
          )}
        </section>
      )}

      <section aria-labelledby="list" className="grid gap-5">
        <h2 id="list" className="font-heading text-xl font-semibold">
          What you can rank
        </h2>
        {pitches.open && <p className="text-sm text-muted-foreground">More pitches can come in until pitches close.</p>}
        <div className="grid gap-3">
          <h3 className="font-medium">{looking ? "Pitches" : "Pitches from your section"}</h3>
          {others.length === 0 ? <p className="text-sm text-muted-foreground">{own ? "Nobody else pitched yet." : "Nobody pitched yet."}</p> : <PitchList pitches={others} note={(id) => (others.find((pitch) => pitch.id === id)?.changed ? "Changed since you ranked it" : null)} />}
        </div>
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
      </section>

      {!looking && !has.theirs && (vote || votes.open || opened.votes) && (
        <section aria-labelledby="vote" className="grid gap-4">
          <h2 id="vote" tabIndex={-1} className="scroll-mt-20 font-heading text-xl font-semibold">
            Your choices
          </h2>
          <WhoSeesIt>Only you, your instructors and your track&apos;s staff see your ranking. Other fellows and your TA don&apos;t.</WhoSeesIt>
          {votes.open || opened.votes ? (
            <>
              <VoteForm keptAs={formKey(userId, itemId, "vote")} keptUntil={votes.until} vote={vote} options={options} pitchCredit={own?.credit ?? null} closed={!votes.open} onTeam={onTeam} onSave={saveVote} />
              <Said>{said?.about === "vote" ? said.text : null}</Said>
              {elsewhere === "vote" && <Elsewhere what="vote" />}
            </>
          ) : vote && (
            <dl className="grid gap-3 text-sm [&_dd]:wrap-anywhere [&_dt]:font-medium">
              <div>
                <dt>Your ranking</dt>
                <dd>
                  <ol className="list-decimal pl-5">
                    {vote.picks.map((key, place) => (
                      <li key={key ?? place}>{nameOf(key)}</li>
                    ))}
                  </ol>
                </dd>
              </div>
              {vote.reason && (
                <div>
                  <dt>Why your first choice</dt>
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

      {!looking && mayAsk && <ExcuseBox excuse={excuse} closed={!votes.open} untilVotesClose onAsk={askExcuse} />}
    </div>
  );
}
