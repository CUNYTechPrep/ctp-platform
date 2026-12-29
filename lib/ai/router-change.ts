// Asks CTP's classroom router (docs/ai.md) for a change, and writes down who asked and what came
// of it. Or only checks what a change would do. Server only. The routes check who's asking.

import { z } from "zod";

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { backendName, type Fit } from "./backends";
import type { Router } from "./create-router-key";
import { writeAudits } from "../admin/write-audit";
import { logError, rowId } from "../observability/log";

export type Refused = { ok: false; status: 403 | 404 | 409 | 422 | 502 | 503; message: string; /** The backends that all keys together don't fit in. Nothing changed. */ over?: Fit[]; /** The platform needs that key. Nothing changed. */ platform?: true; /** There was no clear answer, so the change can still happen. */ unclear?: true };
export type SaveResult = { ok: true; /** What to look out for. Left out when it all fits. */ warnings?: Fit[]; /** Whose keys don't use the backend anymore, after a new owner. */ stops?: string[] } | Refused;

/** The list of keys is the address in the settings, and the rest is next to it. */
export const nextToKeys = (router: Router | null, name: "limits" | "backends" | "usage" | "voices" | "models" | "brought") => (router && /\/keys\/?$/.test(router.url) ? router.url.replace(/\/keys\/?$/, `/${name}`) : null);
export const ofKey = (router: Router, routerId: string, name: string) => `${router.url.replace(/\/+$/, "")}/${encodeURIComponent(routerId)}/${name}`;

export const ask = (router: Router, address: string, timeout: number, fetcher: typeof fetch, body?: unknown, method = body ? "PUT" : "GET") =>
  fetcher(address, {
    method,
    headers: { authorization: `Bearer ${router.token}`, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    // A redirect could take the token to another address.
    redirect: "manual",
    signal: AbortSignal.timeout(timeout),
  });

const amount = z.number().nonnegative();
const fitSchema = z.object({ backend: z.string().max(40), kind: z.enum(["near", "still_over", "over", "only_with_failover"]).optional(), no_monthly_limit: z.boolean().optional(), keys_total: amount.nullish(), limit: amount.nullish(), with_failover: amount.nullish(), over: amount.optional() });
const toFit = ({ backend, kind, no_monthly_limit: noLimit, keys_total: keysTotal = null, limit = null, with_failover: withFailover = null, over = 0 }: z.infer<typeof fitSchema>, usual: Fit["kind"]): Fit => ({ backend, name: backendName({ id: backend }), kind: noLimit ? "no_monthly_limit" : kind === "over" ? "still_over" : (kind ?? usual), keysTotal, limit, withFailover, over });
/** An older router doesn't have them. */
export const warningsIn = (answer: unknown): Fit[] => z.object({ warnings: z.array(fitSchema) }).safeParse(answer).data?.warnings.map((each) => toFit(each, "near")) ?? [];
/** From a 409. Null when it's about something else. */
export async function tooMuch(response: Response): Promise<(Refused & { over: Fit[] }) | null> {
  const answer = z.object({ error: z.object({ code: z.literal("over_backend_limit") }), over: z.array(fitSchema).min(1) }).safeParse(await response.json().catch(() => null));
  return answer.success ? { ok: false, status: 409, message: "All keys together could spend more than there is, so this can't be done.", over: answer.data.over.map((each) => toFit(each, "over")) } : null;
}

type About = { targetType: string; targetId: string; metadata: Prisma.InputJsonObject };
export type Change = {
  address: string;
  /** PUT, unless it says something else. */
  method?: "POST" | "DELETE";
  body: Prisma.InputJsonObject;
  /** For the audit log. A change of several things at once has an entry for each. */
  audit: { actorId: string; /** Why. It's on the first entry only, and the router doesn't get it. */ note?: string } & (About | { each: readonly About[] });
  actions: { asked: string; changed: string; refused: string };
  problems: { 400: string; 404?: string; /** For a 409 that isn't about the limits. */ 409?: string; /** Only where it means that the router can't do this, and did nothing. */ 503?: string };
  /** Throws when the answer isn't the one for this change. */
  check: (answer: unknown) => unknown;
};

const done = (warnings: Fit[]): SaveResult => ({ ok: true, ...(warnings.length > 0 ? { warnings } : {}) });
/** Null without a clear answer. */
async function refusalOf(response: Response, problems: Change["problems"]): Promise<Refused | null> {
  const over = response.status === 409 ? await tooMuch(response) : null;
  await response.body?.cancel().catch(() => {});
  if (over) return over;
  if (response.status === 400) return { ok: false, status: 422, message: problems[400] };
  if (response.status === 404 && problems[404]) return { ok: false, status: 404, message: problems[404] };
  if (response.status === 409 && problems[409]) return { ok: false, status: 409, message: problems[409] };
  if (response.status === 503 && problems[503]) return { ok: false, status: 503, message: problems[503] };
  return response.status < 500 ? { ok: false, status: 502, message: "The classroom router refused. Check its settings." } : null;
}

/** What the change would do. Nothing is saved, so nothing is written down. Only for a router that knows `check`: an older one would save it. */
export async function checkChange(router: Router, { address, body, problems }: Pick<Change, "address" | "body" | "problems">, fetcher: typeof fetch, method = "PUT"): Promise<SaveResult> {
  try {
    const response = await ask(router, `${address}?check=1`, 10_000, fetcher, body, method);
    if (!response.ok) {
      const refusal = await refusalOf(response, problems);
      if (refusal) return refusal;
      throw new Error("no clear answer");
    }
    return done(warningsIn(z.looseObject({ check: z.literal(true) }).parse(await response.json())));
  } catch {
    logError("router.change_check.no_answer");
    return { ok: false, status: 502, message: "The classroom router didn't say what this would do. Try again in a moment." };
  }
}

/**
 * Written down before the router is asked, so there's no change without a record of who asked for it.
 * What came of it is a second entry. Without one, the answer was unclear or couldn't be written down.
 */
export async function makeChange(db: Db, router: Router, { address, method, body, audit, actions, problems, check }: Change, fetcher: typeof fetch): Promise<SaveResult> {
  const { actorId, note } = audit;
  const about: readonly About[] = "each" in audit ? audit.each : [{ targetType: audit.targetType, targetId: audit.targetId, metadata: audit.metadata }];
  /** `asked` has the first entry of each. */
  const write = (action: string, asked?: readonly string[]) => writeAudits(db, about.map(({ metadata, ...target }, index) => ({ actorId, ...target, action, metadata: { ...metadata, ...(asked ? { asked: asked[index]! } : {}) }, ...(asked ? {} : { note }) })));
  let asked: string[];
  try {
    asked = (await write(actions.asked)).map(({ id }) => id);
  } catch {
    logError("router.change.not_audited");
    return { ok: false, status: 503, message: "We couldn't write this change down, so nothing changed. Try again in a moment." };
  }
  const record = async (action: string) => {
    try {
      await write(action, asked);
    } catch {
      logError("router.change.not_finished", { auditEntries: asked.flatMap((id) => rowId(id) ?? []) });
    }
  };
  let warnings: Fit[];
  try {
    const response = await ask(router, address, 10_000, fetcher, body, method);
    if (!response.ok) {
      logError("router.change.refused", { status: response.status });
      const refusal = await refusalOf(response, problems);
      if (!refusal) throw new Error("no clear answer");
      await record(actions.refused);
      return refusal;
    }
    const answer = await response.json();
    check(answer);
    warnings = warningsIn(answer);
  } catch {
    logError("router.change.no_answer");
    return { ok: false, status: 502, message: "We couldn't tell if that worked. Reload the page to see how it is now.", unclear: true };
  }
  await record(actions.changed);
  return done(warnings);
}
