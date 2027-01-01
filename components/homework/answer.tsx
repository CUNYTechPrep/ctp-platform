"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { CodeRunner } from "@/components/homework/code-runner";
import type { AskToDraw } from "@/components/homework/describe-drawing";
import { DesignAnswerEditor, DesignAnswerView } from "@/components/homework/design-answers";
import { ClaimBox, EntryBox, EntryList } from "@/components/homework/entry-box";
import { KudosBox, type Helper } from "@/components/homework/kudos-box";
import { QuestionSet, QuestionStatus, type QuestionsOnPage } from "@/components/homework/question-set";
import { HintPanel } from "@/components/homework/hint-panel";
import { EntryWork } from "@/components/homework/entry-work";
import { PickPreview, PickTurns } from "@/components/homework/pick-turns";
import { SaveNote } from "@/components/homework/save-note";
import { FollowUps } from "@/components/homework/follow-ups";
import { InterviewChat } from "@/components/homework/interview-chat";
import { TurnInBox, type TurnInView } from "@/components/homework/turn-in";
import { TurnedInEntry, type EntryPart, type TurnedIn } from "@/components/homework/turned-in-entry";
import { useDraft, type DraftOwner } from "@/components/homework/use-draft";
import { usePicking } from "@/components/homework/use-picking";
import { useChatDrawing, useDesk, type ChatDrawing, type Desk } from "@/components/homework/use-chat-drawing";
import { useInterview, type Post } from "@/components/homework/use-interview";
import { useReady } from "@/components/homework/use-ready";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { DesignAnswer } from "@/lib/homework/design-answers";
import type { Drawn } from "@/lib/homework/describe-drawing";
import { drawChatKey } from "@/lib/homework/kept-draw-chat";
import type { DiagramType } from "@/lib/homework/diagram-types";
import { DIMENSIONS, MAX_LINK_CHARS, NO_CLAIMS, type Claims, type Dimension, type Entry } from "@/lib/homework/entry";
import type { EntryWorkFor } from "@/lib/homework/entry-work";
import type { DraftPatch, Row, Send } from "@/lib/homework/draft-saver";
import type { Copy } from "@/lib/homework/kept-work";
import type { HintState } from "@/lib/homework/hints";
import type { Interview } from "@/lib/homework/interview-state";
import type { Runner } from "@/lib/runner/client";
import { markCode, type TestRun } from "@/lib/homework/test-run";
import { unfinishedPull } from "@/lib/homework/pull-link";
import { unanswered } from "@/lib/homework/questions";
import type { WorkOnPage } from "@/lib/homework/work-changes";
import type { RunnerLanguage, RunnerTests } from "@/lib/runner/protocol";
import { cn } from "@/lib/utils";

export type AnswerProps = DraftOwner & {
  title: string;
  updatedAt: string | null;
  /** "work" saves. "look" is for staff, who can try the code box. "closed" can't change anymore. */
  mode: "work" | "look" | "closed";
  code: { drafts: Record<RunnerLanguage, string>; /** Both when it doesn't say. */ languages?: readonly RunnerLanguage[]; tests: RunnerTests; language: RunnerLanguage; testsFolded: boolean } | null;
  /** Null when the answer isn't drawn. */
  drawing: { answers: DesignAnswer[]; /** The exercise's own type. */ type: DiagramType } | null;
  body: string;
  maxLength: number;
  /** Whether they turn in a link to a pull request, which is saved as the body. */
  repo?: boolean;
  /** The weekly self-advocacy entry. Null for everything else. */
  entry: { claims: Claims; before: Entry[]; helpers: Helper[]; /** What they can pick from, next to it. */ work?: EntryWorkFor | null; /** What the platform has once it's turned in, with the feedback on it. */ turnedIn?: TurnedIn | null } | null;
  /** Set for a set of questions. */
  questions?: QuestionsOnPage | null;
  /** The chat with the interviewer, which also gives the hints. Null when this problem has a hint button instead. */
  interview: Interview | null;
  /** On a set of questions that isn't a quiz: where its two follow-up questions stand. */
  followUps?: Interview | null;
  /** Null when this problem has no hint button. */
  hints: HintState | null;
  /** Whether Haiku is there, so a hint sends their work to Claude. */
  toClaude: boolean;
  turnIn: TurnInView;
  /** The problem, when this lays it out: as the first turn of the chat if there is an interviewer, and above or beside their work if not. */
  beside?: ReactNode;
  /** Work from this browser that wasn't saved. It's in the boxes already, and gets saved first. */
  restored?: Copy;
  /** Stories pass their own. */
  send?: Send;
  makeRunner?: () => Runner;
  post?: Post;
};

const postJson: Post = async (path, body) => {
  try {
    const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  } catch {
    return null;
  }
};

const NOT_SAVED = "Your last change isn't saved yet, so nothing was turned in. Try again in a moment.";

function InterviewBox({ looking, title, opening, changed, ready, desk, fits, ...chat }: { /** Next to the work, and not above it. */ fits: boolean; /** Their drawings, on a design problem. */ desk: Desk | null;  looking: boolean; title: string; opening: ReactNode; itemId: string; userId: string; first: Interview; changed: boolean; ready: boolean; post: Post; beforeSend: () => Promise<boolean>; onAnswered?: () => void; work?: () => WorkOnPage; testRun?: () => TestRun | null }) {
  // Reading replies out loud starts from onReply here, and a microphone goes in through `beside`.
  const draw = useRef<ChatDrawing | null>(null);
  const talk = useInterview({ looking, ...chat, onDraw: (said, diagram) => void draw.current?.draw(said, diagram), openDiagram: desk ? () => draw.current?.sending() ?? 1 : undefined, sinceSent: (seen) => draw.current?.sinceSent(seen) ?? seen });
  const drawing = useChatDrawing(desk, { lines: talk.lines, kept: talk.kept, userId: chat.userId, itemId: chat.itemId });
  useEffect(() => {
    draw.current = drawing;
  });
  return <InterviewChat looking={looking} title={title} opening={opening} talk={talk} changed={changed} ready={ready} drawing={drawing} fits={fits} tests={chat.testRun !== undefined} />;
}

/** The work is on GitHub, so they only turn in the link to its pull request. */
function PullLink({ initial, turnedIn, readOnly, onChange }: { initial: string; /** What they turned in before stays the way it is, also a link to a repo. */ turnedIn: boolean; readOnly: boolean; onChange: (link: string) => void }) {
  const [link, setLink] = useState(initial);
  const problem = link.trim() && !(turnedIn && link === initial) ? unfinishedPull(link) : null;
  return (
    <div className="grid gap-2">
      <Label htmlFor="pull">Link to your pull request</Label>
      <Input
        id="pull"
        type="url"
        inputMode="url"
        placeholder="https://github.com/you/your-repo/pull/1"
        value={link}
        maxLength={MAX_LINK_CHARS}
        readOnly={readOnly}
        aria-describedby="pull-note"
        onChange={(event) => {
          setLink(event.target.value);
          onChange(event.target.value);
        }}
      />
      <p id="pull-note" className="text-sm text-muted-foreground">
        {problem ?? "Each part gets a pull request of its own. Check that your TA can open it."} A few turns from your coding session go in this week&apos;s self-advocacy entry.
      </p>
    </div>
  );
}

/** Where a fellow answers: the code box, the drawings or a box to write in, the hints, and Turn in. It saves as they go. */
export function Answer({ title, itemId, versionId, userId, updatedAt, mode, code, drawing, body, maxLength, repo = false, entry, questions = null, interview, followUps = null, hints: firstHints, toClaude, turnIn, beside, restored, send, makeRunner, post = postJson }: AnswerProps) {
  const draft = useDraft({ itemId, versionId, userId, updatedAt, enabled: mode === "work" && !turnIn.tick, send, restored });
  const ready = useReady();
  const [given, setHints] = useState(firstHints);
  // Turning it in late closes the hints too, with the page still open.
  const hints: HintState | null = given && mode === "closed" && given.block !== "done" ? { ...given, block: "closed" } : given;
  const [changed, setChanged] = useState(restored !== undefined);
  /** Counts changes, so an answer about older work doesn't hide a newer one. */
  const edits = useRef(0);
  /** How many the interviewer has read. */
  const readUpTo = useRef(0);
  /** How the tests went last. The interviewer only hears of it while the code is still the same. */
  const tested = useRef<TestRun | null>(null);
  /** What's on the page now, for the interviewer to hear what changed. */
  const now = useRef<WorkOnPage>({ body, language: code?.language ?? null, drafts: code?.drafts ?? {}, answers: drawing?.answers ?? [] });
  const [claims, setClaims] = useState(entry?.claims ?? NO_CLAIMS);
  const [replies, setReplies] = useState(questions?.replies ?? {});
  const [showsKey, setShowsKey] = useState(false);
  const [turningIn, setTurningIn] = useState(false);
  /** They turned it in on this page. */
  const [justNow, setJustNow] = useState(false);
  /** The parts of a turned-in entry that they're changing here. */
  const [changing, setChanging] = useState<EntryPart[]>([]);
  const router = useRouter();
  // The first save starts the work, and the badge above comes from the server.
  const started = useRef(updatedAt !== null);
  useEffect(() => {
    if (draft.state !== "saved" || started.current) return;
    started.current = true;
    router.refresh();
  }, [draft.state, router]);
  const api = `/api/homework/items/${encodeURIComponent(itemId)}`;

  const change = (patch: DraftPatch) => {
    draft.saver?.change(patch);
    now.current = { body: patch.body ?? now.current.body, language: patch.language ?? now.current.language, drafts: { ...now.current.drafts, ...patch.code }, answers: patch.answers ?? now.current.answers };
    if (patch.code || patch.answers || patch.replies || patch.body !== undefined) {
      edits.current += 1;
      setChanged(true);
    }
  };

  function saveClaims(next: Claims) {
    setClaims(next);
    change({ claims: next });
  }

  const picking = usePicking(claims.agents, (agents) => saveClaims({ ...claims, agents }));
  const { chat } = picking;

  async function askForHint(): Promise<HintState | null> {
    // The server reads the saved work, so save it first.
    if (draft.saver && !(await draft.saver.flush())) return null;
    const read = edits.current;
    const answer = await post(`${api}/hints`, { openedBy: userId, toClaude });
    if (answer?.status !== 200) return null;
    const next = answer.data as HintState;
    setHints(next);
    if (edits.current === read) setChanged(false);
    return next;
  }

  // A TA or an instructor sees the chat too, because it's what fellows see. Nothing they type is sent.
  const canDescribe = mode !== "closed" && toClaude && drawing !== null;
  const describe: AskToDraw = async (text, diagram, earlier) => {
    if (mode === "look" && interview) return { problem: "For a fellow, this part turns into changes to look over. You have no work here, so nothing is drawn. The forms under Palette work for you too." };
    if (mode === "look") return { problem: "For a fellow, this turns into changes to look over. You're only looking, so nothing was sent. The forms under Palette work for you too." };
    const answer = await post(`${api}/drawing`, { openedBy: userId, text, diagram, earlier });
    if (answer?.status === 200) return answer.data as Drawn;
    return { problem: (answer?.data as { message?: string } | undefined)?.message ?? "The platform can't be reached right now. Try again in a moment, or use the forms under Palette." };
  };

  // The interviewer reads the saved work too.
  async function saveForInterviewer(): Promise<boolean> {
    if (draft.saver && !(await draft.saver.flush())) return false;
    readUpTo.current = edits.current;
    return true;
  }

  function testRun(): TestRun | null {
    const { language, drafts } = now.current;
    return language && tested.current?.codeMark === markCode(language, drafts[language] ?? "") ? tested.current : null;
  }

  async function sendIn(): Promise<string | null> {
    if (draft.saver && !(await draft.saver.flush())) return NOT_SAVED;
    const submit = (row: Partial<Row>) => post(`${api}/submit`, { ...row, versionId, openedBy: userId, lateIsFine: turnIn.pastDue });
    const answer = draft.saver ? await draft.saver.inTurn(submit, (sent) => (sent?.status === 200 ? (sent.data as { updatedAt: string }).updatedAt : undefined)) : await submit({ expectedUpdatedAt: updatedAt });
    // It may be in now even without an answer, or have just gone past due.
    // Offline, signed out or after an error of ours, a new page would take away what they typed.
    if (answer && answer.status !== 401 && answer.status < 500) router.refresh();
    if (!answer) return "The platform can't be reached right now. Your work is saved, so try again in a moment.";
    return answer.status === 200 ? null : ((answer.data as { message?: string }).message ?? "That didn't work. Try again in a moment.");
  }

  async function askExcuse(reason: string | null): Promise<string | null> {
    const answer = await post(`${api}/excuse`, { openedBy: userId, reason });
    // Offline, signed out or after an error of ours, a new page would take away what they typed.
    if (answer && answer.status !== 401 && answer.status < 500) router.refresh();
    if (!answer) return "The platform can't be reached right now. Try again in a moment.";
    return answer.status === 200 ? null : ((answer.data as { message?: string }).message ?? "That didn't work. Try again in a moment.");
  }

  async function turnItIn(): Promise<string | null> {
    // What they see has to be what gets turned in, so nothing can change meanwhile.
    setTurningIn(true);
    try {
      const problem = await sendIn();
      setJustNow(problem === null);
      return problem;
    } finally {
      setTurningIn(false);
    }
  }

  const desk = useDesk(drawing?.answers ?? [], drawing?.type);
  const turnedInEntry = mode === "look" ? null : (entry?.turnedIn ?? null);
  /** Every part, until it's turned in. Then only the ones they press Change it for. */
  const canChange = (part: EntryPart) => mode === "work" && (!turnedInEntry || changing.includes(part));
  const preview = mode === "work" && chat && <PickPreview chat={chat} chosen={picking.chosen} fits={picking.fits} onAdd={picking.add} onCancel={picking.stop} />;
  const boxFor = (id: Dimension) => <ClaimBox dimension={id} level={entry?.work?.level ?? null} claim={claims[id]} startsFocused picking={id === "agents" ? preview : undefined} onChange={(patch) => saveClaims({ ...claims, [id]: { ...claims[id], ...patch } })} />;
  const turnInBox = <TurnInBox view={{ ...turnIn, ended: turnedInEntry?.ended }} justNow={justNow} blanks={questions && mode === "work" ? unanswered(questions.questions, replies) : undefined} onTurnIn={turnItIn} onAskExcuse={askExcuse} />;
  /** With an interviewer, one chat does both. */
  const oneChat = canDescribe && interview !== null;
  const interviewer = interview && (
    <InterviewBox fits={Boolean(code ?? drawing)} desk={oneChat ? { ...desk, ask: describe } : null} looking={mode === "look"} title={title} opening={beside} itemId={itemId} userId={userId} first={interview} changed={changed} ready={ready} post={post} work={mode === "look" ? undefined : () => now.current} testRun={mode === "look" || !code ? undefined : testRun} beforeSend={saveForInterviewer} onAnswered={() => edits.current === readUpTo.current && setChanged(false)} />
  );

  const work = (
    <div className="grid min-w-0 content-start gap-6">
      {turnedInEntry && turnInBox}
      {questions?.staffKey && mode === "look" && (
        <Button type="button" variant="outline" size="sm" className="w-fit" aria-pressed={showsKey} onClick={() => setShowsKey(!showsKey)}>
          {showsKey ? "Hide the right answers" : "Show the right answers"}
        </Button>
      )}
      {questions && <QuestionStatus questions={questions.questions} replies={mode === "closed" ? questions.replies : replies} results={questions.results} closed={mode === "closed"} />}
      {!turnIn.tick && (
        // Not a grid, because the note under the work could only stick inside its own row.
        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid min-w-0 gap-4" inert={turningIn || !ready}>
            {questions ? (
              <QuestionSet
                // Closing it shows how they did, with the page still open.
                key={mode === "closed" ? "closed" : "open"}
                questions={questions.questions}
                replies={mode === "closed" ? questions.replies : replies}
                answerKey={(questions.results === "waiting" ? null : questions.results?.key) ?? (showsKey ? (questions.staffKey ?? null) : null)}
                readOnly={mode === "closed"}
                testsFolded={questions.testsFolded}
                makeRunner={makeRunner}
                onChange={(changed) => {
                  setReplies((before) => ({ ...before, ...changed }));
                  change({ replies: changed });
                }}
              />
            ) : code ? (
              <CodeRunner
                initialDrafts={code.drafts}
                initialLanguage={code.language}
                languages={code.languages}
                tests={code.tests}
                testsFolded={code.testsFolded}
                readOnly={mode === "closed"}
                label="Your code"
                makeRunner={makeRunner}
                onChange={(text, language) => change({ language, code: { [language]: text } })}
                onLanguageChange={(language) => change({ language })}
                onTests={(run) => {
                  tested.current = run && { versionId, ...run };
                }}
              />
            ) : drawing ? (
              mode === "closed" ? (
                <DesignAnswerView answers={drawing.answers} />
              ) : (
                <DesignAnswerEditor title={title} initial={drawing.answers} type={drawing.type} tab={desk} onChange={(answers, keys) => {
                    desk.setDrawings(answers.map(({ title: name, diagram }, index) => ({ key: keys[index]!, title: name, diagram })));
                    change({ answers });
                  }} onDescribe={canDescribe && !oneChat ? describe : undefined} editor={oneChat ? desk.editor : undefined} chatKey={drawChatKey(userId, itemId, mode === "look")} />
              )
            ) : entry && turnedInEntry ? (
              <TurnedInEntry
                entry={turnedInEntry}
                claims={claims}
                canChange={mode === "work"}
                boxes={{ ...Object.fromEntries(DIMENSIONS.filter(({ id }) => canChange(id)).map(({ id }) => [id, boxFor(id)])), ...(canChange("kudos") && { kudos: <KudosBox kudos={claims.kudos} helpers={entry.helpers} readOnly={false} onChange={(kudos) => saveClaims({ ...claims, kudos })} /> }) }}
                onChange={(part) => setChanging([...changing, part])}
              />
            ) : entry ? (
              <EntryBox
                claims={claims}
                level={entry.work?.level}
                helpers={entry.helpers}
                readOnly={mode === "closed"}
                onChange={saveClaims}
                picking={preview}
              />
            ) : repo ? (
              <PullLink initial={body} turnedIn={turnIn.turnedIn !== null} readOnly={mode === "closed"} onChange={(link) => change({ body: link })} />
            ) : (
              <div className="grid gap-2">
                <Label htmlFor="answer">Your answer</Label>
                <Textarea id="answer" rows={16} defaultValue={body} maxLength={maxLength} readOnly={mode === "closed"} onChange={(event) => change({ body: event.target.value })} />
              </div>
            )}
          </div>
          {/* Not inside the inert part, because a screen reader skips everything in there. */}
          {mode === "work" && (!turnedInEntry || changing.length > 0 || restored) && <SaveNote state={ready ? draft.state : "loading"} why={draft.why} kept={draft.kept} />}
        </div>
      )}
      {hints && mode !== "look" && <HintPanel state={hints} toClaude={toClaude} changed={changed} onAsk={askForHint} />}
      {mode !== "look" && !turnedInEntry && turnInBox}
      {followUps && mode !== "look" && (turnIn.turnedIn ? (
        <FollowUps title={title} itemId={itemId} userId={userId} first={followUps} post={post} changed={changed} ready={ready} beforeSend={saveForInterviewer} onAnswered={() => edits.current === readUpTo.current && setChanged(false)} />
      ) : (
        <p className="text-sm text-muted-foreground">Once you turn this in, the interviewer asks you two follow-up questions about your code. They aren&apos;t graded, and you don&apos;t have to answer them.</p>
      ))}
      {entry && <EntryList title="Your entries from other weeks" entries={entry.before} by="you" />}
    </div>
  );
  // Next to a turned-in entry only while they change a part that takes something from there.
  if (entry?.work && mode === "work" && (!turnedInEntry || DIMENSIONS.some(({ id }) => canChange(id))))
    return (
      <div className="grid gap-8 lg:grid-cols-[2fr_3fr]">
        <div className="min-w-0 self-start rounded-xl bg-muted/60 p-4 sm:p-5" inert={turningIn || !ready}>
          {chat ? (
            <PickTurns chat={chat} already={picking.already} chosen={picking.chosen} onChoose={picking.setChosen} onBack={picking.stop} itemId={itemId} userId={userId} toClaude={toClaude} post={post} />
          ) : (
            <EntryWork work={entry.work} claims={claims} takes={canChange} userId={userId} cameBack={picking.cameBack} onUse={(dimension, link) => saveClaims({ ...claims, [dimension]: { ...claims[dimension], link } })} onPick={picking.start} />
          )}
        </div>
        <section aria-labelledby="your-entry" className="grid min-w-0 content-start gap-4">
          <h2 id="your-entry" className="font-heading text-xl font-semibold">
            Your entry
          </h2>
          {work}
        </section>
      </div>
    );
  if (turnedInEntry) return <div className="max-w-3xl">{work}</div>;
  if (!beside) return work;
  // With an interviewer, the problem is the first thing said in the chat.
  const problem = interviewer || beside;
  if (code || (drawing && interviewer))
    return (
      <div className="grid gap-8 lg:grid-cols-[2fr_3fr]">
        <div className={cn("min-w-0", interviewer && "lg:sticky lg:top-20 lg:self-start")}>{problem}</div>
        {work}
      </div>
    );
  // A drawing has its own chat to the left of it, so it needs the whole width.
  return (
    <div className={cn("grid gap-8", !drawing && "max-w-3xl")}>
      <div className="min-w-0">{problem}</div>
      {work}
    </div>
  );
}
