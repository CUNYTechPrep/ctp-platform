"use client";

import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";

import { CodeRunner } from "@/components/homework/code-runner";
import { ExcuseBox } from "@/components/homework/excuse-box";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Excuse } from "@/lib/homework/excuse-state";
import { VISIBILITY_SHORT } from "@/lib/profiles/visibility";
import type { Runner } from "@/lib/runner/client";
import { PRACTICE, practiceReply } from "@/lib/tours/practice";
import type { Choice, StepId, TourPage } from "@/lib/tours/steps";

const WAIT_MS = 20_000;
const UNREACHABLE = "The platform can't be reached right now. Try again in a moment.";

/** Null when it worked. */
async function post(url: string, body: object): Promise<{ page?: TourPage; wrong: string | null }> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(WAIT_MS) }).catch(() => null);
  const answer = (await response?.json().catch(() => null)) as { page?: TourPage; message?: string } | null | undefined;
  return response?.ok && answer ? { page: answer.page, wrong: null } : { wrong: answer?.message ?? UNREACHABLE };
}

const PlainLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="w-fit font-medium text-link underline underline-offset-4">
    {children}
  </Link>
);
const Done = ({ children }: { children: ReactNode }) => (
  <p className="flex items-start gap-2">
    <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

const Wrong = ({ children }: { children: string | null }) => children && <p role="alert" className="text-sm text-destructive">{children}</p>;

/** One of the four stops. Its check is there once everything in it is done. */
function Stop({ title, done, children }: { title: string; done: boolean; children: ReactNode }) {
  const id = useId();
  return (
    <li>
      <section aria-labelledby={id} className="grid gap-4 border-t border-border pt-6">
        <h2 id={id} className="flex items-center gap-2 font-heading text-xl font-semibold">
          {title}
          {done && (
            <>
              <CircleCheck className="size-5 shrink-0 text-success" aria-hidden="true" />
              <span className="sr-only">, done</span>
            </>
          )}
        </h2>
        {children}
      </section>
    </li>
  );
}

/** A question with one right answer. */
function Pick({ asks, choices, busy, wrong, onPick }: { asks: string; choices: Choice[]; busy: boolean; wrong: string | null; onPick: (id: string) => void }) {
  const name = useId();
  const [picked, setPicked] = useState("");
  return (
    <form
      className="grid gap-3"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (!busy && picked) onPick(picked);
      }}
    >
      <fieldset className="grid gap-2">
        <legend className="mb-2 font-medium">{asks}</legend>
        {choices.map(({ id, text }) => (
          <label key={id} className="flex w-fit items-start gap-2">
            <input type="radio" name={name} value={id} checked={picked === id} onChange={() => setPicked(id)} className="mt-1 size-4 shrink-0 accent-primary" />
            <span>{text}</span>
          </label>
        ))}
      </fieldset>
      <Button type="submit" variant="outline" className="w-fit" aria-disabled={busy || !picked}>
        Check
      </Button>
      <Wrong>{wrong}</Wrong>
    </form>
  );
}

/** Written answers, in the browser. What someone types here goes nowhere. */
function PracticeInterviewer({ onAsked }: { onAsked: () => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [lines, setLines] = useState<{ asked: string; said: string }[]>([]);
  return (
    <form
      className="grid gap-3"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        const asked = text.trim();
        if (!asked) return;
        setLines((all) => [...all, { asked, said: practiceReply(asked) }]);
        setText("");
        onAsked();
      }}
    >
      <div role="log" aria-label="Practice interviewer" className="grid gap-3">
        {lines.map(({ asked, said }, index) => (
          // Lines are only ever added at the end.
          <div key={index} className="grid gap-2">
            <p className="wrap-anywhere ml-auto max-w-[min(85%,65ch)] rounded-lg bg-primary p-3 text-primary-foreground">
              <span className="sr-only">You asked: </span>
              {asked}
            </p>
            <p className="mr-auto max-w-[min(85%,65ch)] rounded-lg bg-accent p-3 text-accent-foreground">
              <span className="sr-only">Interviewer: </span>
              {said}
            </p>
          </div>
        ))}
      </div>
      <Label htmlFor={id}>Ask the interviewer something</Label>
      <Textarea id={id} value={text} maxLength={500} rows={2} onChange={(event) => setText(event.target.value)} />
      <Button type="submit" variant="outline" className="w-fit" aria-disabled={text.trim() === ""}>
        Ask
      </Button>
    </form>
  );
}

/** The whole of the platform tour. `looking` is for a TA or an instructor: they can try the practice problem, and nothing is saved. */
export function PlatformTour({ itemId, userId, first, excuse, looking = false, makeRunner }: { itemId: string; userId: string; first: TourPage; excuse: Excuse | null; looking?: boolean; /** Stories pass a made-up one. */ makeRunner?: () => Runner }) {
  const router = useRouter();
  const [page, setPage] = useState(first);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<{ step: StepId; text: string } | null>(null);
  const [hint, setHint] = useState(false);
  const sent = useRef(new Set<StepId>());
  const api = `/api/homework/items/${encodeURIComponent(itemId)}`;
  const { done, steps, profile, classOf, levels, turnedIn } = page;
  const has = (step: StepId) => done.includes(step);
  const over = (...these: StepId[]) => !looking && these.every(has);
  const wrongAt = (...these: StepId[]) => (wrong && these.includes(wrong.step) ? wrong.text : null);

  async function did(step: StepId, answer?: string) {
    // The practice steps can come one right after the other, so each one is sent by itself.
    if (looking || has(step) || sent.current.has(step)) return;
    sent.current.add(step);
    setBusy(true);
    setWrong(null);
    const result = await post(`${api}/tour`, { openedBy: userId, step, ...(answer !== undefined && { answer }) });
    sent.current.delete(step);
    setBusy(sent.current.size > 0);
    if (result.wrong !== null) return setWrong({ step, text: result.wrong });
    if (!result.page) return;
    const next = result.page;
    // Answers can come in another order than they were sent.
    setPage((now) => ({ ...next, done: [...new Set([...now.done, ...next.done])], turnedIn: next.turnedIn ?? now.turnedIn }));
    if (next.turnedIn) router.refresh();
  }
  async function askExcuse(reason: string | null): Promise<string | null> {
    const { wrong: said } = await post(`${api}/excuse`, { openedBy: userId, reason });
    if (said === null) router.refresh();
    return said;
  }

  const count = steps.filter(has).length;
  return (
    <div className="grid gap-8">
      {!looking && (
        <p role="status" className="flex items-start gap-2 font-medium">
          {turnedIn && <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />}
          <span>{turnedIn ? `That's the whole tour. It was turned in ${turnedIn}.` : `${count} of ${steps.length} done. It saves as you go, and the last one turns it in.`}</span>
        </p>
      )}
      <ol className="grid gap-8">
        <Stop title="Your profile" done={over("profile")}>
          <p>It&apos;s how other fellows recognize you. Add a picture if you like, and choose who can see the page.</p>
          <ul className="list-disc pl-5">
            <li>{looking ? "Here a fellow sees whether they have a picture." : profile.picture ? "You have a picture." : "You have no picture yet."}</li>
            <li>{looking ? "And who can see their profile." : `Right now ${VISIBILITY_SHORT[profile.visibility]} can see it.`}</li>
          </ul>
          <PlainLink href="/me/profile">Open your profile</PlainLink>
          {over("profile") ? (
            <Done>You said it&apos;s the way you want it. You can change it any time.</Done>
          ) : (
            <Button variant="outline" className="w-fit" aria-disabled={looking || busy} onClick={() => void did("profile")}>
              {profile.picture || looking ? "It's how I want it" : "It's how I want it, without a picture"}
            </Button>
          )}
          <Wrong>{wrongAt("profile")}</Wrong>
        </Stop>

        {steps.includes("syllabus") && (
          <Stop title="The syllabus" done={over("syllabus")}>
            <p>Every class is on it: what we&apos;ll do, when it is and what&apos;s due. The homework of a week is due when your next class starts.</p>
            <PlainLink href="/class-docs">Open the syllabus</PlainLink>
            {over("syllabus") ? (
              <Done>You found it.</Done>
            ) : classOf ? (
              <Pick asks={`When is your Week ${classOf.week} class? That's when the homework of Week ${classOf.week - 1} is due.`} choices={classOf.choices} busy={looking || busy} wrong={wrongAt("syllabus")} onPick={(answer) => void did("syllabus", answer)} />
            ) : (
              <>
                <Button variant="outline" className="w-fit" aria-disabled={looking || busy} onClick={() => void did("syllabus")}>
                  I read this week
                </Button>
                <Wrong>{wrongAt("syllabus")}</Wrong>
              </>
            )}
          </Stop>
        )}

        <Stop title="A practice problem" done={over("tests", "hint", "question")}>
          <p>The interview problems look like this one. It doesn&apos;t have to be right. Run the tests, open the hint, and ask the interviewer something. What you type here isn&apos;t saved, and nobody reads it.</p>
          <h3 className="font-medium">{PRACTICE.title}</h3>
          <p>{PRACTICE.text}</p>
          <CodeRunner initialDrafts={PRACTICE.starters} tests={PRACTICE.tests} makeRunner={makeRunner} onTests={(run) => run && void did("tests")} />
          {over("tests") && <Done>You ran the tests.</Done>}
          {hint || over("hint") ? (
            <p role="status">
              <span className="font-medium">Hint:</span> {PRACTICE.hint}
            </p>
          ) : (
            <Button
              variant="outline"
              className="w-fit"
              onClick={() => {
                setHint(true);
                void did("hint");
              }}
            >
              Give me a hint
            </Button>
          )}
          <h3 className="font-medium">The interviewer</h3>
          <p>In your homework an AI plays the interviewer. Here the answers are written ahead, so ask as many as you like.</p>
          <PracticeInterviewer onAsked={() => void did("question")} />
          <Wrong>{wrongAt("tests", "hint", "question")}</Wrong>
        </Stop>

        {steps.includes("level") && (
          <Stop title="Your advancement" done={over("level")}>
            <p>There are four levels, FE1 to FE4, and everyone starts at FE1. The page says which one you have, and what the next one asks for.</p>
            <PlainLink href="/me/advancement">Open your advancement</PlainLink>
            {over("level") ? <Done>You found it.</Done> : <Pick asks="What does your next level ask for in Agents?" choices={levels} busy={looking || busy} wrong={wrongAt("level")} onPick={(answer) => void did("level", answer)} />}
          </Stop>
        )}
      </ol>
      {!looking && !turnedIn && <ExcuseBox excuse={excuse} onAsk={askExcuse} />}
    </div>
  );
}
