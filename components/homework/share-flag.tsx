"use client";

import { Flag } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { AskFirst } from "@/components/ctp/ask-first";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_NOTE_CHARS } from "@/lib/homework/share-state";

/** Saves the flag with its note, or takes it off with null. Says what is wrong, or null when it worked. */
async function send(submissionId: string, note: string | null): Promise<string | null> {
  const response = await fetch(`/api/homework/submissions/${encodeURIComponent(submissionId)}/share`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ note }) }).catch(() => null);
  return response?.ok ? null : "That wasn't saved. Try again in a moment.";
}

/** For a TA or an instructor who reads an answer: flags it to share in class, with a note for the fellow. */
export function ShareFlag({ submissionId, fellow, note: saved, left = false, onSend = send }: { submissionId: string; fellow: string; /** Null when it isn't flagged. */ note: string | null; /** They moved to another section, which doesn't have this homework. */ left?: boolean; /** Stories pass their own. */ onSend?: typeof send }) {
  const [note, setNote] = useState(saved ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const router = useRouter();
  const id = useId();
  const flagged = saved !== null;
  /** What the platform has. After a save the page takes a moment to say so. */
  const [kept, setKept] = useState(saved ?? "");
  useAskBeforeLeaving(() => note.trim() !== kept, "Your note isn't saved, and leaving loses it. Leave anyway?");

  async function save(next: string | null) {
    setBusy(true);
    const wrong = await onSend(submissionId, next);
    setBusy(false);
    setProblem(wrong);
    if (wrong) return;
    setNote(next ?? "");
    setKept(next ?? "");
    router.refresh();
  }

  return (
    <section aria-labelledby={`${id}-title`} className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <h2 id={`${id}-title`} className="flex items-center gap-2 font-heading text-xl font-semibold">
        <Flag className="size-5 text-primary" aria-hidden="true" /> Share in class
      </h2>
      <p role="status">{flagged ? "Flagged to share in class." : "Not flagged."}</p>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-note`}>Note for Fellow</Label>
        <Textarea id={`${id}-note`} aria-describedby={`${id}-who`} rows={3} value={note} maxLength={MAX_NOTE_CHARS} readOnly={busy} onChange={(event) => setNote(event.target.value)} />
        <p id={`${id}-who`} className="text-sm text-muted-foreground">
          {left ? `${fellow} doesn't have this homework anymore, so they won't see the flag or this note. Other fellows won't either.` : `${fellow} sees the flag and this note. Other fellows don't.`} You can leave it empty.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy || (flagged && note.trim() === saved)} onClick={() => void save(note.trim())}>
          {flagged ? "Save the note" : "Flag to share in class"}
        </Button>
        {flagged && (
          <AskFirst
            trigger={<Button size="sm" variant="outline" disabled={busy}>Take the flag off</Button>}
            name={fellow}
            title="Take the flag off?"
            body={<p>{saved ? `This deletes your note for ${fellow} too. Nobody can bring it back.` : "You can flag it again later."}</p>}
            doIt="Take it off"
            doing="Taking it off..."
            onYes={async () => {
              await save(null);
              // What went wrong shows under the buttons.
              return true;
            }}
          />
        )}
      </div>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </section>
  );
}
