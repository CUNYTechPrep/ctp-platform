import Link from "next/link";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { fitInWords } from "@/lib/ai/backends";

import type { Answer } from "./send-change";

export const BACKENDS_PAGE = "/admin/tokens/backends";

/** Why a change can't be made, or what to look out for when it is. Nothing when there's nothing to say. */
export function AnswerNote({ answer, link = true }: { answer: Answer | null; /** False on the page that it leads to. */ link?: boolean }) {
  if (!answer || (answer.ok && answer.warnings.length === 0)) return null;
  const fits = answer.ok ? answer.warnings : answer.over;
  const stops = !answer.ok;
  return (
    <Alert variant={stops ? "destructive" : "default"}>
      <p className="mb-1 font-medium">{stops ? answer.message : "Look out for this"}</p>
      {fits.length > 0 && (
        <AlertDescription className="grid gap-2">
          <ul className="grid gap-1">
            {fits.map((fit) => (
              <li key={`${fit.backend} ${fit.kind}`}>{fitInWords(fit)}</li>
            ))}
          </ul>
          {stops && <p>Raise the limit of that account first, or set another limit lower.</p>}
          {link && (
            <p>
              <Link href={BACKENDS_PAGE} className="underline underline-offset-4">See the accounts and their limits</Link>
            </p>
          )}
        </AlertDescription>
      )}
    </Alert>
  );
}
