"use client";

import { ArrowLeft, Lock, Sparkles } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { PickedTurnsToRead } from "@/components/homework/picked-turns";
import type { Post } from "@/components/homework/use-interview";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { suggestedAt, turnsToSend } from "@/lib/homework/agent-logs";
import { LOOK_FOR, MIN_LOG_CHARS, type LogAdvice } from "@/lib/homework/ai-log";
import type { PickedFrom, PickedTurn, PickedTurns } from "@/lib/homework/entry";
import { cn } from "@/lib/utils";

/** A chat that's open to pick from. The turns are the way they'd be saved. */
export type ChatToPick = { from: PickedFrom; title: string; turns: PickedTurn[] };

const NO_ANSWER = "The platform can't be reached right now. Try again in a moment.";
const FROM: Record<PickedFrom, string> = { session: "Coding session", interview: "Interviewer chat", drawing: "Drawing chat" };

/** The turns someone checked, in the order of the chat. It says where something between two of them is left out. */
export function toPicked({ from, turns }: ChatToPick, chosen: ReadonlySet<number>): PickedTurns | null {
  const at = [...chosen].sort((a, b) => a - b);
  if (at.length === 0) return null;
  return { from, turns: at.map((index, place) => ({ who: turns[index]!.who, text: turns[index]!.text, ...(place > 0 && index !== at[place - 1]! + 1 && { gap: true as const }) })) };
}

function LookYourself() {
  return (
    <div className="grid gap-2">
      <p>Look for a moment like one of these:</p>
      <ul className="grid list-disc gap-1 pl-5">
        {LOOK_FOR.map((moment) => (
          <li key={moment}>{moment}</li>
        ))}
      </ul>
    </div>
  );
}

/** One chat, turn by turn, with a box to check on each. Nothing leaves the browser, unless they ask for suggestions. */
export function PickTurns({ chat, already, chosen, onChoose, onBack, itemId, userId, toClaude, post }: { chat: ChatToPick; /** Turns that are in the entry. */ already: ReadonlySet<number>; chosen: ReadonlySet<number>; onChoose: (chosen: Set<number>) => void; onBack: () => void; itemId: string; userId: string; /** False when Haiku isn't set up. */ toClaude: boolean; post: Post }) {
  const id = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const [why, setWhy] = useState<Map<number, string>>(new Map());
  const [asked, setAsked] = useState<{ is: "no" | "busy" | "done" | "failed"; says: string }>({ is: "no", says: "" });
  const [advice, setAdvice] = useState("");
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  const text = turnsToSend(chat.turns);
  const short = text.length < MIN_LOG_CHARS;

  async function ask() {
    setAsked({ is: "busy", says: "Reading the chat…" });
    const answer = await post(`/api/homework/items/${encodeURIComponent(itemId)}/log`, { openedBy: userId, log: text, from: chat.from });
    const data = (answer?.data ?? {}) as { advice?: LogAdvice; message?: string };
    if (answer?.status !== 200 || !data.advice) return setAsked({ is: "failed", says: data.message ?? NO_ANSWER });
    if (data.advice.written) return setAsked({ is: "failed", says: "No good suggestions came back. You can ask again, and each time counts for today." });
    const found = new Map<number, string>();
    let count = 0;
    for (const moment of data.advice.moments) {
      const at = suggestedAt(moment.turns, chat.turns);
      if (at.length === 0) continue;
      count += 1;
      at.forEach((index, place) => found.set(index, place === at.length - 1 ? moment.why : (found.get(index) ?? "")));
    }
    setWhy(found);
    setAdvice(data.advice.advice);
    setAsked({ is: "done", says: count === 0 ? "Nothing in this chat stood out." : count === 1 ? "1 suggestion. It's marked below." : `${count} suggestions. They're marked below.` });
  }

  const toggle = (index: number, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(index);
    else next.delete(index);
    onChoose(next);
  };

  return (
    <div className="grid min-w-0 gap-4">
      <Button type="button" variant="ghost" size="sm" className="w-fit" onClick={onBack}>
        <ArrowLeft aria-hidden="true" /> All your work
      </Button>
      <div>
        <h2 ref={title} tabIndex={-1} className="font-heading text-xl font-semibold break-words outline-none">
          {chat.title}
        </h2>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Lock className="size-3.5 shrink-0" aria-hidden="true" /> {FROM[chat.from]}. Only you see this side.
        </p>
      </div>
      <div className="grid gap-2 rounded-lg border border-border bg-card p-4 text-sm">
        {toClaude ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" size="sm" variant="outline" disabled={short || asked.is === "busy"} onClick={() => void ask()}>
                <Sparkles aria-hidden="true" /> Find good turns with AI
              </Button>
              <p role="status">{asked.is === "failed" ? "" : asked.says}</p>
            </div>
            <p className="text-muted-foreground">{short ? "This chat is too short for suggestions. Pick the turns yourself." : "This sends the chat to Claude, and CTP doesn't save it. You aren't graded by AI, and you choose what to use."}</p>
            {asked.is === "failed" && (
              <p role="alert" className="text-destructive">
                {asked.says}
              </p>
            )}
            {(asked.is === "failed" || short) && <LookYourself />}
            {asked.is === "done" && advice && (
              <p>
                <span className="font-semibold">Next time:</span> {advice}
              </p>
            )}
          </>
        ) : (
          <LookYourself />
        )}
      </div>
      <div role="region" aria-label="The chat" tabIndex={0} className="max-h-[65vh] min-w-0 overflow-y-auto rounded-lg border border-border p-2">
        <ul className="grid gap-2">
          {chat.turns.map(({ who, text: said }, index) => {
            const isIn = already.has(index);
            const checked = isIn || chosen.has(index);
            return (
              <li key={index} className={cn("grid min-w-0 gap-2 rounded-lg border bg-card p-3", checked ? "border-primary" : "border-border")}>
                <div className="flex min-w-0 items-start gap-3">
                  <Checkbox id={`${id}-${index}`} checked={checked} disabled={isIn} aria-describedby={`${id}-${index}-said`} className="mt-0.5" onCheckedChange={(on) => toggle(index, on === true)} />
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <label htmlFor={`${id}-${index}`} className="text-sm font-semibold">
                      {who}
                      {isIn && <span className="font-normal text-muted-foreground"> (in Agents)</span>}
                    </label>
                    <p id={`${id}-${index}-said`} className="wrap-anywhere whitespace-pre-wrap">
                      {said}
                    </p>
                  </div>
                </div>
                {why.has(index) && <p className="rounded-md bg-accent px-3 py-2 text-sm text-accent-foreground">{why.get(index) ? `Suggested: ${why.get(index)}` : "Suggested, with the one after it."}</p>}
              </li>
            );
          })}
        </ul>
      </div>
      <p role="status" className="font-medium">
        {chosen.size === 1 ? "1 turn picked" : `${chosen.size} turns picked`}
      </p>
    </div>
  );
}

/** What goes in the entry, exactly the way staff will read it, with the button that puts it there. */
export function PickPreview({ chat, chosen, fits, onAdd, onCancel }: { chat: ChatToPick; chosen: ReadonlySet<number>; /** Whether there's room. */ fits: boolean; onAdd: () => void; onCancel: () => void }) {
  const picked = toPicked(chat, chosen);
  const rest = chat.turns.length - chosen.size;
  return (
    <div role="group" aria-label="Turns to add" className="grid min-w-0 gap-3 rounded-lg border-2 border-primary p-4">
      <p className="font-semibold">Staff will see exactly this</p>
      {picked ? <PickedTurnsToRead picked={picked} by="you" /> : <p className="text-muted-foreground">Check a few turns in the chat, and they show up here.</p>}
      {picked && (
        <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>{rest > 0 && "The rest of the chat stays with you. "}Only the turns you add count toward a promotion. Keys and email addresses that we recognize are hidden, so check for anything else private.</span>
        </p>
      )}
      {!fits && (
        <p role="alert" className="text-sm text-destructive">
          Those are more turns than fit. Uncheck some, or take some out of Agents.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={!picked || !fits} onClick={onAdd}>
          {chosen.size === 1 ? "Add this turn to Agents" : chosen.size > 1 ? `Add these ${chosen.size} turns to Agents` : "Add to Agents"}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
