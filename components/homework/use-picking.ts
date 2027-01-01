"use client";

import { useState } from "react";

import { toPicked, type ChatToPick } from "@/components/homework/pick-turns";
import { pickedOf } from "@/lib/homework/agent-logs";
import { MAX_PICKED, MAX_PICKS, MAX_TURNS_CHARS, turnsLength, type Claims } from "@/lib/homework/entry";

/** Picking turns from one chat for the part about agents. Nothing goes in before they add it. */
export function usePicking(agents: Claims["agents"], onAdd: (agents: Claims["agents"]) => void) {
  /** The chat they're picking turns from now, and which ones. */
  const [chat, setChat] = useState<ChatToPick | null>(null);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [cameBack, setCameBack] = useState(false);
  const picked = agents.picked ?? [];
  const already = chat ? pickedOf(chat.from, chat.turns, picked) : new Set<number>();
  const adding = chat && toPicked(chat, chosen);
  const fits = !adding || (picked.length < MAX_PICKS && adding.turns.length <= MAX_PICKED && turnsLength({ ...agents, picked: [...picked, adding] }) <= MAX_TURNS_CHARS);
  const stop = () => {
    setChat(null);
    setCameBack(true);
  };
  return {
    chat,
    chosen,
    already,
    fits,
    cameBack,
    setChosen,
    stop,
    start(next: ChatToPick) {
      setChat(next);
      setChosen(new Set());
    },
    add() {
      if (!adding || !fits) return;
      onAdd({ ...agents, picked: [...picked, adding] });
      stop();
    },
  };
}
