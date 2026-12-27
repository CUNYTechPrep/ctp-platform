// The shapes and words of what the pages show about voice. Without the database, so the stories can use it.
// lib/ai/voice-use.ts saves and counts.

/** Null is not reported, which isn't 0. A sum leaves out what wasn't reported. */
export type VoiceUsed = {
  /** Replies of the interviewer that were read out loud. */
  replies: number;
  characters: number | null;
  /** ElevenLabs' own unit. */
  credits: number | null;
  /** Questions someone asked out loud. */
  questions: number;
  seconds: number | null;
  estUsd: number | null;
  /** At least one of them came back without one of its numbers. */
  missing: boolean;
  people: number;
};
export const NO_VOICE: VoiceUsed = { replies: 0, characters: null, credits: null, questions: 0, seconds: null, estUsd: null, missing: false, people: 0 };

export type VoiceItem = { itemId: string; week: number; title: string; used: VoiceUsed };
export type PlatformVoice = {
  all: VoiceUsed;
  /** How many of them were TAs and instructors trying it. */
  tries: number;
  /** Only the days with something, the newest first. */
  days: { day: string; used: VoiceUsed }[];
  items: VoiceItem[];
  /** The ten who used it the most, among the people the reader looks after. */
  people: { userId: string; name: string | null; used: VoiceUsed }[];
};

const upTo = (value: number, digits: number) => value.toLocaleString("en-US", { maximumFractionDigits: digits });
/** `count` is how many there were. Without any, the number is 0 and not missing. */
const amount = (count: number, value: number | null, words: (value: number) => string) => (count === 0 ? words(0) : value === null ? "Not reported" : words(value));

export const charactersOf = ({ replies, characters }: VoiceUsed) => amount(replies, characters, (value) => upTo(value, 0));
export const creditsOf = ({ replies, credits }: VoiceUsed) => amount(replies, credits, (value) => upTo(value, 0));
export const minutesOf = ({ questions, seconds }: VoiceUsed) => amount(questions, seconds, (value) => (value > 0 && value < 3 ? "less than 0.1" : upTo(value / 60, 1)));
export const costOf = ({ questions, estUsd }: VoiceUsed) => amount(questions, estUsd, (value) => (value > 0 && value < 0.01 ? "less than $0.01" : value.toLocaleString("en-US", { style: "currency", currency: "USD" })));
