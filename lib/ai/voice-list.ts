// The voices that apps can speak with, through CTP's classroom router (docs/ai.md). The shapes and words,
// for the page and the stories. lib/ai/router-voices.ts asks the router.

import { z } from "zod";

/** What an app sends, and the voice's id at ElevenLabs. */
export type Voice = { name: string; id: string };
export type VoiceList = { voices: Voice[]; default: string };
export type RouterVoices =
  | ({ state: "ok"; /** Staff saved this list. Without one it's the router's own. */ set: boolean; own: VoiceList; max: number } & VoiceList)
  | { state: "off" | "unavailable" };

/** One in the ElevenLabs account. Its name and its sample come from there, so they're not to be trusted. */
export type AccountVoice = Voice & { sample: string | null };
export type AccountVoices = { state: "ok"; voices: AccountVoice[]; more: boolean } | { state: "off" | "no_key" | "not_allowed" | "failed" };

export const MAX_VOICES = 20;
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
const VOICE_ID = /^[A-Za-z0-9]{10,40}$/;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** What's wrong with a name, or null. */
export const nameProblem = (name: string, others: readonly Voice[]): string | null =>
  !NAME.test(name) ? "Use 1 to 32 letters, numbers, - or _, and start with a letter or a number." : others.some((voice) => same(voice.name, name)) ? "Another voice has that name." : null;
export const idProblem = (id: string): string | null => (VOICE_ID.test(id) ? null : "A voice id has 10 to 40 letters and numbers, and nothing else.");

/** A name that an app can send, from the one at ElevenLabs. */
export function nameFrom(name: string, others: readonly Voice[]): string {
  const plain = name.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 28).replace(/-+$/, "") || "voice";
  for (let number = 1; ; number += 1) {
    const one = number === 1 ? plain : `${plain}-${number}`;
    if (!others.some((voice) => same(voice.name, one))) return one;
  }
}

export const sameList = (a: VoiceList, b: VoiceList) => JSON.stringify([a.default, a.voices.map(({ name, id }) => [name, id])]) === JSON.stringify([b.default, b.voices.map(({ name, id }) => [name, id])]);

const voiceSchema = z.strictObject({ name: z.string().regex(NAME), id: z.string().regex(VOICE_ID) });
export const voiceListSchema = z
  .strictObject({ voices: z.array(voiceSchema).min(1).max(MAX_VOICES), default: z.string() })
  .refine(({ voices }) => new Set(voices.map(({ name }) => name.toLowerCase())).size === voices.length)
  .refine((list) => list.voices.some(({ name }) => name === list.default));
