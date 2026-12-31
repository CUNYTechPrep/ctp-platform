// What the top of an EPL partner's dashboard says about their account: how much of the limit is used, and what's next.
// Months are the router's: they start on the 1st, at midnight UTC.

import { dollars } from "./code-use";
import type { PartnerMonth } from "./partner-account";

const MONTH = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long" });

/** The month that counts now, like "February". */
export const monthOf = (now: Date) => MONTH.format(now);

export type LimitInWords = {
  /** What's going on, in one sentence. */
  title: string;
  next: string;
  note?: string;
  /** Everything on the account is at a stop, or as good as. The title says why. */
  stopped: boolean;
};

export function limitInWords({ used, ctpLimit, ownLimit, holds }: Pick<PartnerMonth, "used" | "ctpLimit" | "ownLimit" | "holds">, now: Date): LimitInWords {
  // CTP's own 0 has to go first. Changing theirs wouldn't start anything.
  if (holds === 0) return { title: `${ctpLimit === 0 ? "CTP's" : "Your"} limit is ${dollars(0)}, so everything on your account is stopped.`, next: ctpLimit === 0 ? "Contact CTP to start it again." : "Change your limit to start it again.", stopped: true };
  const next = `The count starts again on ${monthOf(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)))} 1.`;
  const note = holds === null ? "There's no limit on your account." : "At the limit, everything on your account stops until then.";
  if (used.state !== "ok") return { title: "How much is used isn't available right now.", next: "Try again in a minute.", note: holds === null ? note : "The limits still hold.", stopped: false };
  if (holds === null) return { title: `${dollars(used.usd)} is used this month.`, next, note, stopped: false };
  return { title: `${dollars(used.usd)} of ${holds === ownLimit ? "your" : "CTP's"} ${dollars(holds)} limit is used.`, next, note, stopped: used.usd >= holds };
}
