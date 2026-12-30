/** Sends something to one of the partner's routes. `message` is why it didn't work. */
export async function send<Answer = unknown>(url: string, method: "POST" | "PUT" | "DELETE", body: unknown): Promise<{ ok: true; answer: Answer } | { ok: false; message: string }> {
  try {
    const response = await fetch(url, { method, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    const answer = (await response.json().catch(() => null)) as (Answer & { message?: string }) | null;
    return response.ok && answer ? { ok: true, answer } : { ok: false, message: answer?.message ?? "That didn't work. Try again in a moment." };
  } catch {
    return { ok: false, message: "We couldn't tell if that worked. Check your connection, then reload the page." };
  }
}
