import { Flag } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { SharedAnswer } from "@/lib/homework/share-state";
import { formatClassTime } from "@/lib/homework/weeks";

/** Tells a fellow that their answer was picked to share in class, with the note that came with it. */
export function SharedNotice({ shared: { note, review } }: { shared: SharedAnswer }) {
  return (
    <Alert role="note" className="mb-6 max-w-3xl">
      <Flag className="size-4" aria-hidden="true" />
      <AlertTitle className="leading-snug">Your answer was picked to share in class</AlertTitle>
      <AlertDescription className="grid gap-2">
        <p>
          {review && `It's for the homework review in Week ${review.week}${review.at ? `, ${formatClassTime(review.at)}` : ""}. `}
          You&apos;ll show it on your screen and talk through it.{!review?.at && " Your TA or instructor will say when."}
        </p>
        {note && (
          <p className="whitespace-pre-wrap break-words">
            <strong className="font-medium">Note for you:</strong> {note}
          </p>
        )}
        <p className="text-muted-foreground">Only you, your TA and your instructor see this.</p>
      </AlertDescription>
    </Alert>
  );
}
