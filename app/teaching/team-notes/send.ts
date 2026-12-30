export type Answer = { ok: true } | { ok: false; status: number; message: string };

/** Sends something about a note. Never throws, and waits 15 seconds at most. */
export async function sendNote(method: "PUT" | "PATCH" | "DELETE", body: object): Promise<Answer> {
  try {
    const response = await fetch("/api/teaching/team-notes", { method, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
    if (response.ok) return { ok: true };
    const { message } = ((await response.json().catch(() => null)) ?? {}) as { message?: string };
    return { ok: false, status: response.status, message: message ?? "Try again in a moment." };
  } catch {
    return { ok: false, status: 0, message: "The platform isn't answering, so this may not be saved. Try again in a moment." };
  }
}
