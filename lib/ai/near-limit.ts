// The keys that are close to a limit, or past it, for the first tokens page.

import { dayInUtc, dollars, everyPart, limitsOf, monthQuota, perLimits, type CodeUse } from "./code-use";
import { works } from "./key-dates";
import { limitAmount, LIMIT_NAMES, PERIODS, shareOf, warningOf } from "./limit-names";
import type { Quota } from "../homework/quota";

export const paceInWords = ({ warning, runsOut }: Quota) => (warning === "out" ? "Used up" : warning === "close" ? "Close to running out" : warning === "on-pace" && runsOut ? `Runs out around ${dayInUtc(runsOut)}` : null);

export type NearLimit = { /** The key's id in the router, and the part. */ id: string; keyId: string; keyName: string; part: string; amount: string; says: string; share: number };

/** The fullest first. A key that doesn't work anymore can't use more, and a limit of 0 is turned off on purpose. */
export function nearLimits(use: CodeUse, now: Date): NearLimit[] {
  if (use.state !== "ok") return [];
  const budgets = perLimits(use.keys, now).filter((key) => works(key, now) && key.limit > 0).flatMap((key): NearLimit[] => {
    const says = paceInWords(monthQuota(key, now));
    return says ? [{ id: `${key.id} code`, keyId: key.id, keyName: key.name, part: LIMIT_NAMES.code, amount: `${dollars(key.used)} of ${dollars(key.limit)} ${PERIODS.month}`, says, share: Math.min(key.used / key.limit, 1) }] : [];
  });
  // Keys that share their limits can each work for something else, so every part counts, once.
  const working = [...use.keys, ...use.models].filter((key) => works(key, now));
  const parts = [...new Set(working.map(limitsOf))].flatMap((id) => {
    const same = working.filter((key) => limitsOf(key) === id);
    // The budget for coding is one of the parts too.
    return everyPart(same).filter(({ name }) => name !== "code").flatMap((part): NearLimit[] => {
      const says = warningOf(part);
      const key = same.find((one) => one.parts?.some(({ name }) => name === part.name))!;
      return says && part.limit ? [{ id: `${key.id} ${part.name}`, keyId: key.id, keyName: key.name, part: LIMIT_NAMES[part.name], amount: `${limitAmount(part.used, part.unit)} of ${limitAmount(part.limit, part.unit)} ${PERIODS[part.period]}`, says, share: shareOf(part) }] : [];
    });
  });
  return [...budgets, ...parts].sort((a, b) => b.share - a.share || a.keyName.localeCompare(b.keyName));
}
