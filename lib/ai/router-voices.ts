// Reads and sets the voices that apps can speak with, in CTP's classroom router (docs/ai.md). Server only.
// The route and the page check that it's an Admin.

import { z } from "zod";

import { auditNoteSchema } from "../admin/audit-note";
import type { Db } from "../auth/store";
import type { Router } from "./create-router-key";
import { ask, makeChange, nextToKeys, type SaveResult } from "./router-change";
import { MAX_VOICES, sameList, voiceListSchema, type AccountVoices, type RouterVoices, type VoiceList } from "./voice-list";

/** What was there before staff saved a list can have other names, so this takes more than a list to save. */
const list = z.object({ voices: z.array(z.object({ name: z.string().min(1).max(100), id: z.string().min(1).max(100) })).min(1).max(100), default: z.string() });
const answerSchema = list.extend({ set: z.boolean(), setting: list, max: z.number().int().positive() });

export const voicesSchema = z.strictObject({
  /** The whole list, or null for the router's own. */
  list: voiceListSchema.nullable(),
  /** The list they were looking at. Someone else can have changed it. */
  seen: list,
  note: auditNoteSchema,
});

export async function readRouterVoices(router: Router | null, fetcher: typeof fetch = fetch): Promise<RouterVoices> {
  const address = nextToKeys(router, "voices");
  if (!router || !address) return { state: "off" };
  try {
    const response = await ask(router, address, 3_000, fetcher);
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      // A router from before there was a list to set.
      if (response.status === 404) return { state: "off" };
      console.error(`classroom router: no voices, status ${response.status}`);
      return { state: "unavailable" };
    }
    const { voices, default: usual, set, setting, max } = answerSchema.parse(await response.json());
    return { state: "ok", voices, default: usual, set, own: setting, max: Math.min(max, MAX_VOICES) };
  } catch {
    console.error("classroom router: no voices, because it didn't answer in time or not in its format");
    return { state: "unavailable" };
  }
}

/** A sample's address, when it's a plain one. The page only plays it. The stand-in router on this computer has its own. */
function sampleFrom(url: string | null | undefined, router: Router): string | null {
  if (!url || url.length > 2_000 || !URL.canParse(url)) return null;
  const { protocol, username, password, port, origin, href } = new URL(url);
  return !username && !password && ((protocol === "https:" && !port) || origin === new URL(router.url).origin) ? href : null;
}

const accountSchema = z.object({
  available: z.boolean(),
  reason: z.enum(["no_key", "not_allowed", "failed"]).optional().catch("failed"),
  voices: z.array(z.object({ id: z.string(), name: z.string(), sample: z.string().nullish() })).max(1_000),
  more: z.boolean(),
});

/** The voices in the ElevenLabs account, to pick from. Without them, an Admin can still type an id. */
export async function readAccountVoices(router: Router | null, fetcher: typeof fetch = fetch): Promise<AccountVoices> {
  const address = nextToKeys(router, "voices");
  if (!router || !address) return { state: "off" };
  try {
    const response = await ask(router, `${address}/account`, 6_000, fetcher);
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return { state: response.status === 404 ? "off" : "failed" };
    }
    const { available, reason, voices, more } = accountSchema.parse(await response.json());
    if (!available) return { state: reason ?? "failed" };
    // Characters nobody can see could make one look like another.
    const plain = (name: string) => name.replace(/[\p{Cc}\p{Cf}]/gu, "").trim().slice(0, 100) || "No name";
    return { state: "ok", more, voices: voices.filter(({ id }) => /^[A-Za-z0-9]{10,40}$/.test(id)).map(({ id, name, sample }) => ({ id, name: plain(name), sample: sampleFrom(sample, router) })) };
  } catch {
    console.error("classroom router: no voices of the account, because it didn't answer in time or not in its format");
    return { state: "failed" };
  }
}

const names = ({ voices }: VoiceList) => voices.map(({ name }) => name);

export async function saveRouterVoices(db: Db, router: Router | null, { actorId, list: next, seen, note }: { actorId: string } & z.infer<typeof voicesSchema>, fetcher: typeof fetch = fetch): Promise<SaveResult> {
  const address = nextToKeys(router, "voices");
  const now = await readRouterVoices(router, fetcher);
  if (!router || !address || now.state !== "ok") {
    return now.state === "unavailable" ? { ok: false, status: 502, message: "The classroom router didn't answer, so nothing changed. Try again in a moment." } : { ok: false, status: 503, message: "Changing voices isn't set up yet." };
  }
  if (!sameList(now, seen)) return { ok: false, status: 409, message: "Someone changed the voices in the meantime, so nothing changed. Reload the page to see them." };
  const after = next ?? now.own;
  const has = (voices: VoiceList, { name, id }: { name: string; id: string }) => voices.voices.some((voice) => voice.name === name && voice.id === id);
  const metadata = {
    voices: after.voices.map(({ name, id }) => ({ name, id })),
    default: after.default,
    own: next === null,
    added: names({ ...after, voices: after.voices.filter((voice) => !has(now, voice)) }),
    removed: names({ ...now, voices: now.voices.filter((voice) => !has(after, voice)) }),
  };
  return makeChange(db, router, {
    address,
    body: next ? { voices: next.voices.map(({ name, id }) => ({ name, id })), default: next.default } : { voices: null },
    audit: { actorId, targetType: "router_voices", targetId: "all", metadata, note },
    actions: { asked: "router_voices.change_asked", changed: "router_voices.changed", refused: "router_voices.change_refused" },
    problems: { 400: "The classroom router didn't take this list of voices. Nothing changed." },
    check: (answer) => {
      if (!sameList(answerSchema.parse(answer), after)) throw new Error("another list");
    },
  }, fetcher);
}
