// What someone typed on the page that asks for a code, and until when they can. Pure, so the page and the server share it.

/** "short" can't be any code: there are digits missing. Everything with a letter in it is meant as a backup code. */
export type TypedCode = "short" | "app" | "backup";

/** However they typed it: with spaces, a dash or capitals. */
export const plainCode = (typed: string) => typed.toLowerCase().replace(/[\s-]/g, "");

export function kindOf(typed: string): TypedCode {
  const code = plainCode(typed);
  if (/^\d{0,5}$/.test(code)) return "short";
  return /^\d+$/.test(code) ? "app" : "backup";
}

export const SIX_DIGITS = "Type all 6 digits from your app.";

const TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
/** "3:42 PM, New York time" */
export const untilWords = (date: Date) => `${TIME.format(date).replace(/\u202f/g, " ")}, New York time`;
