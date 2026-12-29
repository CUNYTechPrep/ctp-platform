import type { SavedText, SaveInput } from "@/lib/class-docs/parts";

export type Sent = { ok: true; saved: SavedText } | { ok: false; message: string; /** What's wrong in one box. */ field?: "title" | "body"; /** What somebody else saved in the meantime. */ theirs?: SavedText };

const UNCLEAR = "We couldn't tell if that was saved. Your words are still here. Press Save again.";

export async function sendText(input: SaveInput): Promise<Sent> {
  const response = await fetch("/api/teaching/class-docs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) }).catch(() => null);
  const body = (await response?.json().catch(() => null)) as { saved?: SavedText; message?: string; fieldErrors?: Partial<Record<"title" | "body", string>> } | null | undefined;
  if (response?.ok && body?.saved) return { ok: true, saved: body.saved };
  if (response?.status === 409 && body?.saved) return { ok: false, message: "", theirs: body.saved };
  if (response?.status === 401) return { ok: false, message: "You're signed out, so that wasn't saved. Copy your words, and sign in again." };
  if (response?.status === 404) return { ok: false, message: "That wasn't saved, because you don't teach this track in this semester anymore. Copy your words before you leave." };
  if (response?.status === 422) {
    const field = body?.fieldErrors?.title ? "title" : body?.fieldErrors?.body ? "body" : undefined;
    return { ok: false, message: (field && body?.fieldErrors?.[field]) || body?.message || "That can't be saved.", ...(field ? { field } : {}) };
  }
  return { ok: false, message: UNCLEAR };
}
