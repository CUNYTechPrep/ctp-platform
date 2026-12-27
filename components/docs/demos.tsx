"use client";

// Demos for the help pages. Each scene is a real part of the platform, with
// answers written here in place of a server. Nothing in this file may make a
// request, and nobody's homework goes in it: the snack vote isn't a problem we give.

import { useRef, useState } from "react";

import { DemoPlayer } from "@/components/docs/demo-player";
import { pause, type Step } from "@/components/docs/demo-steps";
import type { AskToDraw } from "@/components/homework/describe-drawing";
import { DiagramEditor } from "@/components/homework/diagram-editor";
import { HintPanel } from "@/components/homework/hint-panel";
import { InterviewChat } from "@/components/homework/interview-chat";
import { useChatDrawing, type Desk } from "@/components/homework/use-chat-drawing";
import type { Talk } from "@/components/homework/use-interview";
import type { KeptChat } from "@/components/homework/use-kept-chat";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Diagram } from "@/lib/homework/diagram";
import type { HintState } from "@/lib/homework/hints";
import type { ChatLine, Interview, Say } from "@/lib/homework/interview-state";
import { mergeChat } from "@/lib/homework/kept-chat";

const THINKING_MS = 700;

const FIRST_TRY = "Go through the votes and count each snack. The biggest count wins.";
const HINTS = [
  { tier: 1, text: "You go through the votes once. What do you have to write down on the way, so you don't lose count?" },
  { tier: 2, text: "You need a snack's count from its name. What could keep the two of them together?" },
];

function HintScene() {
  const [text, setText] = useState("");
  const [state, setState] = useState<HintState>({ hints: [], block: "empty" });
  const [asked, setAsked] = useState("");
  async function onAsk() {
    await pause(THINKING_MS);
    const next: HintState = { hints: HINTS.slice(0, state.hints.length + 1), block: "locked" };
    setState(next);
    setAsked(text);
    return next;
  }
  return (
    <div className="grid gap-4">
      <p>A club votes on a snack. Say how you&apos;d find the winner.</p>
      <div className="grid gap-2">
        <Label htmlFor="demo-answer">Your answer</Label>
        <Textarea id="demo-answer" rows={3} value={text} onChange={(event) => setText(event.target.value)} />
      </div>
      <HintPanel state={state} toClaude={false} changed={text !== asked} onAsk={onAsk} />
    </div>
  );
}

const HINT_STEPS: Step[] = [
  { says: "Write what you'd try first. The first hint opens once there's something there.", type: FIRST_TRY, into: "Your answer" },
  { says: "Press Get a hint. It asks about what you wrote, and the next hint is locked again.", press: "Get a hint" },
  { says: "Change your answer. That opens the next one.", type: `${FIRST_TRY} I'd keep a list of snacks with a number next to each.`, into: "Your answer" },
  { says: "Press Get hint 2.", press: "Get hint 2" },
];

export const HintsDemo = () => <DemoPlayer title="Getting hints" steps={HINT_STEPS} scene={HintScene} />;

const NOTHING_DRAWN: Diagram = { nodes: [], edges: [] };
const NOTHING = { columns: [], to: "", label: "", from_column: "", to_column: "" };
const DRAWN: Awaited<ReturnType<AskToDraw>>[] = [
  {
    changes: [
      { ...NOTHING, do: "add_table", table: "books", columns: ["title", "shelf_id"] },
      { ...NOTHING, do: "add_table", table: "shelves", columns: ["id", "room"] },
    ],
    leftOut: false,
  },
  { changes: [{ ...NOTHING, do: "add_arrow", table: "books", to: "shelves", from_column: "shelf_id", to_column: "id" }], leftOut: false },
];

function DrawingScene() {
  const onDescribe: AskToDraw = async (_text, diagram) => {
    await pause(THINKING_MS);
    return DRAWN[diagram.nodes.length === 0 ? 0 : 1]!;
  };
  return <DiagramEditor initial={NOTHING_DRAWN} kinds={["table"]} label="Example diagram" onChange={() => {}} onDescribe={onDescribe} />;
}

const DRAWING_STEPS: Step[] = [
  { says: "Say which tables you want, and what's in each one.", type: "a books table with title and shelf_id. A shelves table with id and room.", into: "What to draw" },
  { says: "Press Draw it. You see how it would look, and your drawing hasn't changed yet.", press: "Draw it" },
  { says: "Press Use this, and the tables go in your drawing.", press: "Use this" },
  { says: "Say what points at what.", type: "books.shelf_id points to shelves.id", into: "What to draw" },
  { says: "Press Draw it again.", press: "Draw it" },
  { says: "Press Use this. The arrow goes from one column to the other, and shelf_id gets an FK tag. Undo takes the last change back.", press: "Use this" },
];

export const DrawingDemo = () => <DemoPlayer title="Describing a drawing" steps={DRAWING_STEPS} scene={DrawingScene} />;

const START: Interview = { hints: [], sent: 0, out: null, common: null, stuck: null, done: null, closed: false };
const REPLIES: Record<Say["action"], { theirs: Pick<ChatLine, "kind" | "text">; reply: Omit<ChatLine, "position"> }> = {
  message: { theirs: { kind: "MESSAGE", text: "" }, reply: { kind: "ANSWER", text: "Yes, two snacks can tie. Then give back both of them.", tier: null } },
  stuck: { theirs: { kind: "STUCK", text: "I'm stuck." }, reply: { kind: "HINT", text: HINTS[0]!.text, tier: 1 } },
  done: { theirs: { kind: "DONE", text: "I'm done." }, reply: { kind: "CLOSING", text: "What does your plan do when nobody votes?", tier: null } },
};

/** It comes after their answer to the first one, and starts from it. */
const SECOND = { kind: "CLOSING" as const, text: "You count each vote once. What does that cost when the whole school votes?", tier: null };

const LAST = { kind: "CLOSING" as const, text: "That's both of my questions. Thanks for talking it through. Look over your work once more, and turn it in when you're ready.", tier: null };

function InterviewScene() {
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [sending, setSending] = useState(false);
  const sent = lines.filter(({ kind }) => kind === "MESSAGE").length;
  const asked = lines.filter(({ kind }) => kind === "CLOSING").length;
  const talk: Talk = {
    interview: { ...START, sent, done: asked === 0 ? null : asked < 3 ? "answer" : "finished" },
    lines,
    kept: { lines, ready: true, stays: true, add: () => {}, clear: () => setLines([]) },
    sending,
    problem: null,
    help: null,
    say: async (what) => {
      const { theirs, reply } = what.action === "message" && asked === 2 ? { theirs: REPLIES.message.theirs, reply: LAST } : what.action === "message" && asked === 1 ? { theirs: REPLIES.message.theirs, reply: SECOND } : REPLIES[what.action];
      setSending(true);
      await pause(THINKING_MS);
      setLines((now) => [...now, { ...theirs, text: what.action === "message" ? what.text : theirs.text, position: now.length + 1, tier: null }, { ...reply, position: now.length + 2 }]);
      setSending(false);
      return true;
    },
  };
  return (
    <InterviewChat title="Example" opening={<p>A club votes on a snack. Write the part that finds the winner.</p>} talk={talk} changed={false} />
  );
}

const INTERVIEW_STEPS: Step[] = [
  { says: "Ask about something the problem leaves out.", type: "Can two snacks tie?", into: "Your message" },
  { says: "Press Send, and you get an answer about the problem.", press: "Send" },
  { says: "Press I'm stuck for a hint. It's the same four hints, in the same order.", press: "I'm stuck" },
  { says: "Press I'm done for a closing question. This doesn't turn anything in.", press: "I'm done" },
  { says: "Answer it.", type: "Then nobody wins. I count each vote once and say so", into: "Your message" },
  { says: "Press Send. The last question comes by itself, and it starts from what you said.", press: "Send" },
  { says: "Answer that one too.", type: "One look at each vote, so it grows with the school", into: "Your message" },
  { says: "Press Send. That's the end, and you can still ask something.", press: "Send" },
];

const BOTH = "a books table with title. Can a book have two authors?";

function OneChatScene() {
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [drawing, setDrawing] = useState(NOTHING_DRAWN);
  const [sending, setSending] = useState(false);
  const replace = useRef<((diagram: Diagram, said: string) => void) | null>(null);
  const kept: KeptChat = { lines, ready: true, stays: true, add: (said) => setLines((now) => mergeChat(now, said)), clear: () => setLines([]) };
  const desk: Desk = {
    drawings: [{ key: 0, title: "", diagram: drawing }],
    open: 0,
    setOpen: () => {},
    type: "tables",
    ask: async () => {
      await pause(THINKING_MS);
      return { changes: [{ ...NOTHING, do: "add_table", table: "books", columns: ["title"] }], leftOut: false };
    },
    replace: (_key, diagram, said) => replace.current?.(diagram, said),
  };
  const chat = useChatDrawing(desk, { lines, kept, userId: "demo", itemId: "demo" });
  const say = async (what: Say) => {
    if (what.action !== "message") return false;
    setSending(true);
    await pause(THINKING_MS);
    const said: ChatLine[] = [{ position: lines.length + 1, kind: "MESSAGE", text: what.text, tier: null }, { position: lines.length + 2, kind: "ANSWER", text: "It can. Some have three.", tier: null }];
    kept.add(said, true);
    setSending(false);
    void chat?.draw(said, 1);
    return true;
  };
  return (
    <div className="grid gap-6">
      <InterviewChat title="Example" opening={<p>A library wants to find its books. Draw the tables.</p>} talk={{ interview: { ...START, sent: lines.length / 2 }, lines, kept, sending, problem: null, help: null, say }} changed={false} drawing={chat} />
      <DiagramEditor initial={NOTHING_DRAWN} kinds={["table"]} label="Example diagram" onChange={setDrawing} onReady={(put) => void (replace.current = put)} />
    </div>
  );
}

const ONE_CHAT_STEPS: Step[] = [
  { says: "Say what's in your design. You can ask something in the same message.", type: BOTH, into: "Your message" },
  { says: "Press Send. You get an answer, and what you said is drawn under it.", press: "Send" },
  { says: "Press Use this, and the table goes in your drawing. Undo takes it back.", press: "Use this" },
];

/** A design problem with an interviewer: one chat that draws and answers. */
export const OneChatDemo = () => <DemoPlayer title="Drawing in the interviewer's chat" steps={ONE_CHAT_STEPS} scene={OneChatScene} />;

export const InterviewerDemo = () => <DemoPlayer title="Talking with the interviewer" steps={INTERVIEW_STEPS} scene={InterviewScene} />;
