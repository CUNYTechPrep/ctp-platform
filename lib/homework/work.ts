// Questions about a piece of work that saving, hints and turning in all ask.

import { createHash } from "node:crypto";

import type { RunnerLanguage } from "../runner/protocol";
import type { HomeworkKindName } from "./problem-files";

export type Work = { body: string; language: RunnerLanguage | null; drafts: Partial<Record<RunnerLanguage, string>> };

const squeeze = (text: string) => text.replace(/\s+/g, "");

/** Nothing of their own yet: an empty box, or code that is still the code they started with. */
export function isUntouched(kind: HomeworkKindName, work: Work, starters: Partial<Record<RunnerLanguage, string>>): boolean {
  if (kind === "TICK") return false;
  if (kind === "WRITING") return squeeze(work.body) === "";
  const code = squeeze((work.language && work.drafts[work.language]) || "");
  return code === "" || code === squeeze((work.language && starters[work.language]) || "");
}

/** Changes when the work does. Spaces and blank lines don't count, so they don't open the next hint. */
export function workHash({ body, drafts }: Work): string {
  return createHash("sha256").update(JSON.stringify([squeeze(body), squeeze(drafts.typescript ?? ""), squeeze(drafts.python ?? "")])).digest("hex");
}
