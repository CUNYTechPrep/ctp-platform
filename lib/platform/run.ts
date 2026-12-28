// Loads the cards and the views. One that fails or takes too long says so in its own place, and the rest goes on.

import type { ReactNode } from "react";

import { logError } from "@/lib/observability/log";
import type { Card, Shown } from "./feature";
import { CantRead, readerOf, type Read, type Sources } from "./read";

export const CARD_TIMEOUT_MS = 12_000;

export type Loaded<Value> = { state: "ok"; value: Value; /** Some of its numbers are made up. */ sample: boolean } | { state: "off" | "unavailable" | "failed" | "slow" };
export type LoadedCard = { title: string; about?: string; result: Loaded<Shown> };

export async function load<Value>(sources: Sources, get: (read: Read) => Promise<Value>, timeout = CARD_TIMEOUT_MS): Promise<Loaded<Value>> {
  let sample = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"slow">((resolve) => (timer = setTimeout(() => resolve("slow"), timeout)));
  try {
    // In a promise of its own, so a card that throws before it waits for anything is caught too.
    const value = await Promise.race([Promise.resolve().then(() => get(readerOf(sources, () => (sample = true)))).then((got) => ({ got })), late]);
    return value === "slow" ? { state: "slow" } : { state: "ok", value: value.got, sample };
  } catch (error) {
    if (error instanceof CantRead) return { state: error.why };
    logError("dashboard.card.failed", {}, error);
    return { state: "failed" };
  } finally {
    clearTimeout(timer);
  }
}

export const loadCards = (sources: Sources, cards: readonly Card[]): Promise<LoadedCard[]> => Promise.all(cards.map(async ({ title, about, load: get }) => ({ title, about, result: await load(sources, get) })));
export const loadView = (sources: Sources, view: (read: Read) => Promise<ReactNode>): Promise<Loaded<ReactNode>> => load(sources, view);
