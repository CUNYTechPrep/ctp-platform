// Keeps what Cloudflare answered for a minute, so opening the dashboard again doesn't ask again. In this Worker's memory only:
// the numbers are counts without anyone's name, and another copy of the Worker asks for itself.

/** How long an answer is good for, and how long we wait after there was none. */
export const KEEP_MS = 60_000;
export const RETRY_MS = 10_000;
const MOST = 20;

const answers = new Map<string, { value: { state: string }; until: number }>();

/** Only the finished answer is kept. A request can't wait for something that another request asked for. */
export async function keep<Value extends { state: string }>(key: string, get: () => Promise<Value>, clock: () => number = Date.now): Promise<Value> {
  const asked = clock();
  const there = answers.get(key);
  if (there && asked < there.until) return there.value as Value;
  const value = await get();
  const answered = clock();
  if (value.state !== "ok") {
    // Another request may have got an answer while this one waited.
    const newer = answers.get(key);
    if (newer?.value.state === "ok" && answered < newer.until) return newer.value as Value;
  }
  answers.delete(key);
  // Not being connected takes no time to find out.
  if (value.state === "off") return value;
  if (answers.size >= MOST) answers.delete(answers.keys().next().value!);
  // The numbers are as old as the question, but the wait starts when there was no answer.
  answers.set(key, { value, until: value.state === "ok" ? asked + KEEP_MS : answered + RETRY_MS });
  return value;
}

export const forgetAnswers = () => answers.clear();
