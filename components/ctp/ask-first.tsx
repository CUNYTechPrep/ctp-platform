"use client";

import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { saysWhy } from "@/lib/admin/audit-note";

import { useMenuWindow, WindowTrigger } from "@/components/ctp/menu-window";
import { WhyBox } from "./why-box";

type Props = {
  /** Who or what it's about. Only a screen reader gets it, on the button that opens this. */
  name: string;
  title: string;
  body: ReactNode;
  /** Like "Remove". */
  doIt: string;
  doing: string;
  keep?: string;
  /** Takes nothing away. */
  quiet?: boolean;
  /** Asks for a note for the audit log. */
  why?: "needed" | "optional";
  /** Another button to open it with. */
  trigger?: ReactNode;
  /** True closes it. */
  onYes: (note: string) => Promise<boolean>;
};

/** Asks first. It says what happens, and closes when it did. */
export function AskFirst({ name, title, body, doIt, doing, keep = "Keep", quiet = false, why, trigger, onYes }: Props) {
  const { open, setOpen, onCloseAutoFocus } = useMenuWindow();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) setNote("");
        setOpen(next);
      }}
    >
      <WindowTrigger>{trigger ?? <Button variant="ghost" size="sm">{doIt}<span className="sr-only"> {name}</span></Button>}</WindowTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription asChild>
            <div className="grid gap-3">{body}</div>
          </DialogDescription>
        </DialogHeader>
        {why && <WhyBox value={note} onChange={setNote} needed={why === "needed"} disabled={busy} />}
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>{keep}</Button>
          <Button
            variant={quiet ? "default" : "destructive"}
            disabled={busy || !saysWhy(note, why === "needed")}
            onClick={async () => {
              setBusy(true);
              const close = await onYes(note);
              setBusy(false);
              if (close) setOpen(false);
            }}
          >
            {busy ? doing : doIt}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
