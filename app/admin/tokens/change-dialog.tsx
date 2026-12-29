"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";

import { useMenuWindow, WindowTrigger } from "@/components/ctp/menu-window";
import { WhyBox } from "@/components/ctp/why-box";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { saysWhy } from "@/lib/admin/audit-note";

import { AnswerNote } from "./answer-note";
import { closeListFirst } from "./owner-box";
import { sendChange, type Answer } from "./send-change";

type Props = {
  /** The button that opens it. */
  trigger: ReactNode;
  title: string;
  description: ReactNode;
  url: string;
  /** What to send, or null while there's nothing to save or something is wrong. */
  body: unknown;
  /** Said once it's saved. */
  done: string;
  /** Each change in words, for the look before saving. */
  changes: ReactNode[];
  /** More lines about what changes, from what the server found. */
  more?: (answer: Extract<Answer, { ok: true }>) => ReactNode[];
  /** Puts the boxes back to what holds now. */
  onOpen?: () => void;
  /** Whether a warning links to the page with the accounts. */
  link?: boolean;
  /** The audit log needs a note for this one. */
  why?: boolean;
  /** The boxes. */
  children?: (busy: boolean) => ReactNode;
};

/** Changes something in the classroom router in two steps: first the router says what it would do, and then it's saved. */
export function ChangeDialog({ trigger, title, description, url, body, done, changes, more, onOpen, link, why = false, children }: Props) {
  const router = useRouter();
  const { open, setOpen, onCloseAutoFocus } = useMenuWindow();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  /** There from the second step on. */
  const [checked, setChecked] = useState<Answer | null>(null);
  const [failed, setFailed] = useState<Answer | null>(null);

  async function look(event: FormEvent) {
    event.preventDefault();
    if (busy || !body) return;
    setBusy(true);
    setFailed(null);
    setChecked(await sendChange(url, body, { check: true }));
    setBusy(false);
  }

  async function save() {
    setBusy(true);
    const answer = await sendChange(url, why ? { ...(body as object), note } : body);
    setBusy(false);
    if (answer.ok) {
      setOpen(false);
      toast.success(done, { description: "It can take a minute until every key follows." });
    } else setFailed(answer);
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) {
          onOpen?.();
          setNote("");
        }
        setChecked(null);
        setFailed(null);
        setOpen(next);
      }}
    >
      <WindowTrigger>{trigger}</WindowTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto" onEscapeKeyDown={closeListFirst} onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {checked ? (
          <div className="grid gap-4">
            <ul aria-label="What changes" className="grid gap-1 text-sm">
              {[...changes, ...(checked.ok && more ? more(checked) : [])].map((change, index) => (
                <li key={index}>{change}</li>
              ))}
            </ul>
            <div role="status">{checked.ok && checked.warnings.length === 0 && !failed && <p className="text-sm text-muted-foreground">All keys together fit in every backend that has a limit.</p>}</div>
            <AnswerNote answer={failed ?? checked} link={link} />
            {checked.ok && why && <WhyBox value={note} onChange={setNote} needed disabled={busy} autoFocus />}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => { setChecked(null); setFailed(null); }} disabled={busy}>Back</Button>
              {/* Focus was on the button that's gone now. */}
              {checked.ok && <Button type="button" autoFocus={!why} onClick={() => void save()} disabled={busy || !saysWhy(note, why)}>{busy ? "Saving..." : "Save"}</Button>}
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={(event) => void look(event)} noValidate className="grid gap-4">
            {children?.(busy)}
            <DialogFooter>
              <Button type="submit" disabled={busy || !body}>{busy ? "Checking..." : "Continue"}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
