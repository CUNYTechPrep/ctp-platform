// The keys that are close to a limit, or past it, for the first tokens page.

import { dayInUtc, dollars, monthQuota, perLimits, type CodeUse } from "./code-use";
import { works } from "./key-dates";
import { limitAmount, LIMIT_NAMES, PERIODS, shareOf, warningOf } from "./limit-names";
import type { Quota } from "../homework/quota";

export const paceInWords = ({ warning, runsOut }: Quota) => (warning === "out" ? "Used up" : warning === "close" ? "Close to running out" : warning === "on-pace" && runsOut ? `Runs out around ${dayInUtc(runsOut)}` : null);

export type NearLimit = { /** The key's id in the router, and the part. */ id: string; keyId: string; keyName: string; part: string; amount: string; says: string; share: number };

/** The fullest first. A key that doesn't work anymore can't use more, and a limit of 0 is turned off on purpose. */
export function nearLimits(use: CodeUse, now: Date): NearLimit[] {
  if (use.state !== "ok") return [];
  const [codes, models] = [perLimits(use.keys, now), perLimits(use.models, now)];
  const budgets = codes.filter((key) => works(key, now) && key.limit > 0).flatMap((key): NearLimit[] => {
    const says = paceInWords(monthQuota(key, now));
    return says ? [{ id: `${key.id} code`, keyId: key.id, keyName: key.name, part: LIMIT_NAMES.code, amount: `${dollars(key.used)} of ${dollars(key.limit)} ${PERIODS.month}`, says, share: Math.min(key.used / key.limit, 1) }] : [];
  });
  // The budget for Claude Code is one of the parts too.
  const parts = [...codes.map((key) => ({ ...key, parts: key.parts?.filter(({ name }) => name !== "code") })), ...models].filter((key) => works(key, now)).flatMap((key) =>
    (key.parts ?? []).flatMap((part): NearLimit[] => {
      const says = warningOf(part);
      return says && part.limit ? [{ id: `${key.id} ${part.name}`, keyId: key.id, keyName: key.name, part: LIMIT_NAMES[part.name], amount: `${limitAmount(part.used, part.unit)} of ${limitAmount(part.limit, part.unit)} ${PERIODS[part.period]}`, says, share: shareOf(part) }] : [];
    }),
  );
  return [...budgets, ...parts].sort((a, b) => b.share - a.share || a.keyName.localeCompare(b.keyName));
}
