"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** Takes a chat out of this browser, after asking. `note` says what stays. */
export function ClearChat({ note, onClear, disabled }: { note: string; onClear: () => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={disabled}>
          Clear this chat
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Clear this chat?</DialogTitle>
          <DialogDescription>There&apos;s no other copy, so download it first if you want to keep it. A file you download stays on this computer until you delete it. {note}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Keep it
          </Button>
          <Button
            onClick={() => {
              setOpen(false);
              onClear();
            }}
          >
            Clear it
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
